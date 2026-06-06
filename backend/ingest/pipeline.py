"""
Ingestion pipeline — run once (or re-run to pick up new entries).

What it does:
1. Reads the Google Sheet for all form responses
2. For each candidate, downloads the CV PDF from Drive (cached locally)
3. Extracts text from the PDF via pdfplumber
4. Optionally calls a local LLM (qwen2.5:7b via Ollama) to extract a structured
   profile and produce a normalised description — vocabulary-independent indexing
5. Builds ChromaDB documents per candidate:
   - "form"    : all form text fields concatenated
   - "cv"      : CV text chunks (overlapping 800-char windows)
   - "profile" : LLM-normalised profile summary (when Ollama enabled)
6. Stores structured metadata + extracted_profile JSON in SQLite

Run:
    cd backend
    python -m ingest.pipeline

Args:
    --limit N      Only process first N rows (testing)
    --reindex      Re-embed even if already indexed (required when changing models)
"""

import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

import pandas as pd
import pdfplumber
import chromadb
from sentence_transformers import SentenceTransformer

from db.models import init_db, get_session, Candidate
from db.config import settings
from ingest.gdrive import download_cv_from_drive, load_sheet_as_dataframe


# ── Column name mapping ────────────────────────────────────────────────────────
COL_MAP = {
    "Timestamp":                                                         "timestamp",
    "Name":                                                              "name",
    "Email address":                                                     "email",
    "Contact number":                                                    "phone",
    "University":                                                        "university",
    "Course":                                                            "course",
    "Are you an Undergraduate or Graduate?":                             "degree_type",
    "What specific areas of technology excite you the most? ":          "tech_interests",
    "What motivated you to apply to ThingsNode specifically?":          "motivation",
    "Name the best technical project you have worked on (academic or personal).": "best_project_name",
    "What is the biggest challenge you faced in this project, and how did you solve it as a team?": "best_project_challenge",
    "Which programming languages, frameworks, or tools are you most comfortable with? (e.g., Python, Docker, React, AWS, SQL, etc.)": "tools_comfortable",
    "Rate your skills on the following aspects on a scale of 1-5 (5 being the highest score). [Problem Solving]": "rating_problem_solving",
    "Our office hours are Monday to Friday, 9:30 AM to 5:30 PM. Are you able to commit to working physically from the office during these times?": "office_hours_ok",
    "What is your earliest available start date, and are there any existing academic commitments that might require flexibility?": "start_date_text",
    "Upload your CV/Resume":                                             "cv_drive_url",
    "How do you see your career progress in these fields after your graduation? ": "career_vision",
    "What skills are you most looking forward to developing during this internship?": "skills_to_develop",
    "What was the core problem you were solving in this project?":      "project_problem",
    "What was your specific contribution in this project?":             "project_contribution",
    "What is the role you are applying to?":                            "role_applied",
    "What hardware stacks have you engaged with before  , (e.g: Arduino, Raspberry Pi, ESP32 etc.)": "hardware_stacks",
    "Rate your skills on the following aspects on a scale of 1-5 (5 being the highest score). [Programming]": "rating_programming",
    "Rate your skills on the following aspects on a scale of 1-5 (5 being the highest score). [UI/UX Design]": "rating_uiux",
    "Rate your skills on the following aspects on a scale of 1-5 (5 being the highest score). [Backend Development]": "rating_backend",
    "Rate your skills on the following aspects on a scale of 1-5 (5 being the highest score). [Database Management]": "rating_database",
    "Rate your skills on the following aspects on a scale of 1-5 (5 being the highest score). [Cloud Infrastructure]": "rating_cloud",
    "Rate your skills on the following aspects on a scale of 1-5 (5 being the highest score). [Embedded Systems]": "rating_embedded",
    "Rate your skills on the following aspects on a scale of 1-5 (5 being the highest score). [Circuit Design]": "rating_circuit",
    "Rate your skills on the following aspects on a scale of 1-5 (5 being the highest score). [Communication Skills]": "rating_communication",
    "Rate your skills on the following aspects on a scale of 1-5 (5 being the highest score). [Team Collaboration]": "rating_teamwork",
    "Rate your skills on the following aspects on a scale of 1-5 (5 being the highest score). [Debugging]": "rating_debugging",
    "Rate your skills on the following aspects on a scale of 1-5 (5 being the highest score). [Git & Version Control]": "rating_git",
    "Score (out of 100)":                                                "score_final",
    "Remarks":                                                           "remarks",
    "Career Interests (/30)":                                            "score_career",
    "Experience (/40)":                                                  "score_experience",
    "Tech Stack (/30)":                                                  "score_tech",
}


def extract_file_id_from_url(url: str) -> str | None:
    if not url or not isinstance(url, str):
        return None
    for pat in [r"/file/d/([a-zA-Z0-9_-]+)", r"id=([a-zA-Z0-9_-]+)", r"/open\?id=([a-zA-Z0-9_-]+)"]:
        m = re.search(pat, url)
        if m:
            return m.group(1)
    return None


def extract_pdf_text(pdf_path: str) -> str:
    try:
        with pdfplumber.open(pdf_path) as pdf:
            pages = [p.extract_text() for p in pdf.pages if p.extract_text()]
            return "\n\n".join(p.strip() for p in pages)
    except Exception as e:
        print(f"  ⚠ PDF extraction failed for {pdf_path}: {e}")
        return ""


def build_form_text(row: dict) -> str:
    fields = [
        ("Role", row.get("role_applied", "")),
        ("University", row.get("university", "")),
        ("Course", row.get("course", "")),
        ("Degree", row.get("degree_type", "")),
        ("Tech interests", row.get("tech_interests", "")),
        ("Motivation", row.get("motivation", "")),
        ("Best project", row.get("best_project_name", "")),
        ("Project challenge", row.get("best_project_challenge", "")),
        ("Tools and skills", row.get("tools_comfortable", "")),
        ("Hardware", row.get("hardware_stacks", "")),
        ("Career vision", row.get("career_vision", "")),
        ("Skills to develop", row.get("skills_to_develop", "")),
        ("Project problem", row.get("project_problem", "")),
        ("Project contribution", row.get("project_contribution", "")),
    ]
    return "\n".join(f"{lbl}: {val}" for lbl, val in fields if val and str(val).strip())


def chunk_text(text: str, max_chars: int = 800, overlap: int = 100) -> list[str]:
    chunks, start = [], 0
    while start < len(text):
        end = min(start + max_chars, len(text))
        chunks.append(text[start:end])
        if end == len(text):
            break
        start = end - overlap
    return chunks


def safe_int(val) -> int | None:
    try:
        return int(val)
    except (TypeError, ValueError):
        return None


def safe_float(val) -> float | None:
    try:
        return float(val)
    except (TypeError, ValueError):
        return None


# ── LLM profile extraction ─────────────────────────────────────────────────────

def extract_profile_with_llm(cv_text: str, form_text: str) -> dict | None:
    """
    Call the local LLM to extract a structured profile from CV + form text.
    Returns a dict or None if Ollama is disabled / unavailable.

    The result is stored in candidate.extracted_profile (JSON) and also
    converted to a normalised text chunk indexed in ChromaDB as doc_type="profile".
    This makes vocabulary-independent queries (e.g. 'work experience' matching
    CVs that say 'training') work correctly.
    """
    if settings.source_tag_llm != "ollama":
        return None

    prompt = f"""You are a CV analyser for a tech internship programme. Extract structured information from the candidate's CV and form answers below.

Return ONLY valid JSON matching this exact schema — no explanation, no markdown fences:
{{
  "work_experience_count": <integer: total distinct jobs/internships/training positions>,
  "total_experience_months": <integer: approximate total months of work experience>,
  "experience_entries": [
    {{"title": "...", "organization": "...", "type": "full-time|internship|training|contract", "duration_months": <int>}}
  ],
  "projects_count": <integer: personal or academic projects>,
  "certifications_count": <integer>,
  "primary_skills": ["skill1", "skill2"],
  "has_leadership": <boolean: any team lead, club president, captain, head roles>,
  "summary": "<2-3 sentence factual description using standard terminology, e.g. 'Has 3 work experiences including an internship at XYZ. Core skills: Python, React, MySQL.'>"
}}

CV (first 3000 chars):
{cv_text[:3000]}

Form answers:
{form_text[:1000]}
"""

    try:
        import ollama as ollama_client
        resp = ollama_client.generate(
            model=settings.ollama_model,
            prompt=prompt,
            options={"temperature": 0.1},
        )
        raw = resp.get("response", "").strip()
        start, end = raw.find("{"), raw.rfind("}") + 1
        if start != -1 and end > start:
            return json.loads(raw[start:end])
    except Exception as e:
        print(f"  ⚠ LLM profile extraction failed: {e}")
    return None


def build_profile_text(profile: dict) -> str:
    """
    Convert a structured profile dict into a normalised, indexable text chunk.
    Uses standard vocabulary regardless of what the candidate wrote, so queries
    like 'work experience' or 'multiple jobs' match consistently.
    """
    parts = []
    wc = profile.get("work_experience_count", 0)
    if wc:
        parts.append(f"Work experience count: {wc} positions.")
    months = profile.get("total_experience_months", 0)
    if months:
        parts.append(f"Total work experience: {months} months.")
    for entry in profile.get("experience_entries", [])[:6]:
        t = entry.get("type", "").capitalize()
        org = entry.get("organization", "")
        title = entry.get("title", "")
        dur = entry.get("duration_months", 0)
        if org or title:
            parts.append(f"{t} position: {title} at {org} ({dur} months).")
    pc = profile.get("projects_count", 0)
    if pc:
        parts.append(f"Personal and academic projects: {pc}.")
    cc = profile.get("certifications_count", 0)
    if cc:
        parts.append(f"Certifications: {cc}.")
    skills = profile.get("primary_skills", [])
    if skills:
        parts.append(f"Core technical skills: {', '.join(skills[:12])}.")
    if profile.get("has_leadership"):
        parts.append("Has leadership experience (team lead, club officer, or similar role).")
    summary = profile.get("summary", "")
    if summary:
        parts.append(summary)
    return " ".join(parts)


# ── Main pipeline ──────────────────────────────────────────────────────────────

def run_ingestion(limit: int | None = None, reindex: bool = False):
    print("🚀 CV Screener — Ingestion Pipeline")
    print("=" * 50)

    engine = init_db()
    session = get_session(engine)

    chroma_client = chromadb.PersistentClient(path=settings.chroma_db_path)

    # When reindexing, drop the whole collection so dimension changes don't conflict
    if reindex:
        print("\n🗑  Dropping existing ChromaDB collection for full reindex…")
        try:
            chroma_client.delete_collection("candidates")
        except Exception:
            pass

    collection = chroma_client.get_or_create_collection(
        name="candidates",
        metadata={"hnsw:space": "cosine"},
    )

    print(f"\n📦 Loading embedding model: {settings.embedding_model}")
    embedder = SentenceTransformer(settings.embedding_model)

    llm_enabled = settings.source_tag_llm == "ollama"
    if llm_enabled:
        print(f"🤖 LLM profile extraction enabled: {settings.ollama_model}")

    print("\n📊 Loading Google Sheet data…")
    try:
        df = load_sheet_as_dataframe(
            settings.google_service_account_key,
            settings.google_sheet_id,
        )
        print(f"   Found {len(df)} rows")
    except Exception as e:
        print(f"❌ Failed to load sheet: {e}")
        print("   Make sure GOOGLE_SERVICE_ACCOUNT_KEY and GOOGLE_SHEET_ID are set in .env")
        return

    if limit:
        df = df.head(limit)
        print(f"   (Limited to first {limit} rows)")

    df = df.rename(columns={k: v for k, v in COL_MAP.items() if k in df.columns})

    processed = skipped = errors = 0

    for idx, row in df.iterrows():
        name = str(row.get("name", "")).strip()
        email = str(row.get("email", "")).strip()

        if not name or name.lower() in ("nan", ""):
            skipped += 1
            continue

        print(f"\n[{idx+1}] {name} ({email})")

        existing = session.query(Candidate).filter(Candidate.email == email).first()
        if existing and not reindex:
            print(f"   ⏭  Already ingested — skipping (use --reindex to force)")
            skipped += 1
            continue

        candidate = existing or Candidate()

        # Structured fields
        try:
            ts_raw = row.get("timestamp")
            if ts_raw and str(ts_raw).strip() not in ("", "nan"):
                candidate.timestamp = pd.to_datetime(ts_raw)
        except Exception:
            pass

        candidate.name = name
        candidate.email = email
        candidate.phone = str(row.get("phone", "")).strip()
        candidate.university = str(row.get("university", "")).strip()
        candidate.course = str(row.get("course", "")).strip()
        candidate.degree_type = str(row.get("degree_type", "")).strip()
        candidate.role_applied = str(row.get("role_applied", "")).strip()
        candidate.tech_interests = str(row.get("tech_interests", "")).strip()
        candidate.motivation = str(row.get("motivation", "")).strip()
        candidate.best_project_name = str(row.get("best_project_name", "")).strip()
        candidate.best_project_challenge = str(row.get("best_project_challenge", "")).strip()
        candidate.tools_comfortable = str(row.get("tools_comfortable", "")).strip()
        candidate.hardware_stacks = str(row.get("hardware_stacks", "")).strip()
        candidate.career_vision = str(row.get("career_vision", "")).strip()
        candidate.skills_to_develop = str(row.get("skills_to_develop", "")).strip()
        candidate.project_problem = str(row.get("project_problem", "")).strip()
        candidate.project_contribution = str(row.get("project_contribution", "")).strip()
        candidate.start_date_text = str(row.get("start_date_text", "")).strip()
        oh = str(row.get("office_hours_ok", "")).strip().lower()
        candidate.office_hours_ok = oh == "yes" if oh in ("yes", "no") else None

        candidate.rating_problem_solving = safe_int(row.get("rating_problem_solving"))
        candidate.rating_programming = safe_int(row.get("rating_programming"))
        candidate.rating_uiux = safe_int(row.get("rating_uiux"))
        candidate.rating_backend = safe_int(row.get("rating_backend"))
        candidate.rating_database = safe_int(row.get("rating_database"))
        candidate.rating_cloud = safe_int(row.get("rating_cloud"))
        candidate.rating_embedded = safe_int(row.get("rating_embedded"))
        candidate.rating_circuit = safe_int(row.get("rating_circuit"))
        candidate.rating_communication = safe_int(row.get("rating_communication"))
        candidate.rating_teamwork = safe_int(row.get("rating_teamwork"))
        candidate.rating_debugging = safe_int(row.get("rating_debugging"))
        candidate.rating_git = safe_int(row.get("rating_git"))
        candidate.score_career = safe_float(row.get("score_career"))
        candidate.score_experience = safe_float(row.get("score_experience"))
        candidate.score_tech = safe_float(row.get("score_tech"))
        candidate.score_final = safe_float(row.get("score_final"))
        candidate.remarks = str(row.get("remarks", "")).strip() or None

        # CV download + extraction
        cv_url = str(row.get("cv_drive_url", "")).strip()
        file_id = extract_file_id_from_url(cv_url)
        candidate.cv_drive_url = cv_url
        candidate.cv_drive_file_id = file_id

        cv_text = ""
        if file_id:
            local_path = Path(settings.cv_storage_path) / f"{file_id}.pdf"
            candidate.cv_local_path = str(local_path)

            if not local_path.exists():
                print(f"   📥 Downloading CV…")
                try:
                    download_cv_from_drive(
                        settings.google_service_account_key, file_id, str(local_path)
                    )
                    print(f"   ✅ Downloaded → {local_path.name}")
                except Exception as e:
                    print(f"   ⚠ Download failed: {e}")
            else:
                print(f"   📂 CV cached locally")

            if local_path.exists():
                cv_text = extract_pdf_text(str(local_path))
                candidate.cv_text = cv_text
                print(f"   📄 Extracted {len(cv_text)} chars from PDF")
        else:
            print(f"   ⚠ No CV file ID found")

        if not existing:
            session.add(candidate)
        session.commit()
        session.refresh(candidate)

        # Build ChromaDB documents
        form_text = build_form_text(row.to_dict())
        docs_to_index, ids_to_index, metas_to_index = [], [], []

        base_meta = {
            "candidate_id": candidate.id,
            "name": candidate.name,
            "email": candidate.email or "",
            "university": candidate.university or "",
            "role_applied": candidate.role_applied or "",
        }

        if form_text.strip():
            docs_to_index.append(form_text)
            ids_to_index.append(f"{candidate.id}__form")
            metas_to_index.append({**base_meta, "doc_type": "form"})

        if cv_text.strip():
            for i, chunk in enumerate(chunk_text(cv_text)):
                docs_to_index.append(chunk)
                ids_to_index.append(f"{candidate.id}__cv__{i}")
                metas_to_index.append({**base_meta, "doc_type": "cv", "chunk_index": i})

        # LLM profile extraction — vocabulary-independent index document
        if llm_enabled and (cv_text or form_text):
            print(f"   🤖 Extracting structured profile via LLM…")
            profile = extract_profile_with_llm(cv_text, form_text)
            if profile:
                candidate.extracted_profile = profile
                session.commit()
                profile_text = build_profile_text(profile)
                if profile_text.strip():
                    docs_to_index.append(profile_text)
                    ids_to_index.append(f"{candidate.id}__profile")
                    metas_to_index.append({**base_meta, "doc_type": "profile"})
                    wc = profile.get("work_experience_count", "?")
                    print(f"   ✅ Profile extracted (work_experience_count={wc})")

        if docs_to_index:
            embeddings = embedder.encode(docs_to_index, show_progress_bar=False).tolist()
            try:
                existing_ids = collection.get(where={"candidate_id": candidate.id})["ids"]
                if existing_ids:
                    collection.delete(ids=existing_ids)
            except Exception:
                pass
            collection.add(
                documents=docs_to_index,
                embeddings=embeddings,
                ids=ids_to_index,
                metadatas=metas_to_index,
            )
            candidate.chroma_indexed = True
            session.commit()
            print(f"   🔍 Indexed {len(docs_to_index)} chunks in ChromaDB")

        processed += 1

    print(f"\n{'='*50}")
    print(f"✅ Done — processed: {processed}, skipped: {skipped}, errors: {errors}")
    session.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="CV Screener Ingestion Pipeline")
    parser.add_argument("--limit", type=int, default=None)
    parser.add_argument("--reindex", action="store_true",
                        help="Re-embed all candidates; drops and recreates the ChromaDB collection")
    args = parser.parse_args()
    run_ingestion(limit=args.limit, reindex=args.reindex)
