"""
Search engine — weighted multi-filter similarity ranking with LLM query expansion.

How it works:
1. For each enabled filter term, optionally expand it to N synonymous phrasings via
   the local LLM (qwen2.5:7b via Ollama). Results are cached in memory.
2. Query ChromaDB with all expanded query vectors; take the best-scoring chunk
   per candidate across all variants.
3. Per candidate, aggregate scores across filters:
     final_score = Σ (best_chunk_score_for_filter_i × weight_i) / Σ weight_i
4. Fully soft ranking — no candidate is excluded, just ranked lower.
5. Source snippets (matching text chunks) are stored per filter per candidate.

Setting SOURCE_TAG_LLM=none disables expansion and falls back to single-vector search.
"""

import json
import threading
from dataclasses import dataclass, field
from collections import defaultdict

import chromadb
from sentence_transformers import SentenceTransformer
from sqlalchemy.orm import Session

from db.models import Candidate
from db.config import settings


@dataclass
class FilterTerm:
    term: str
    weight: float = 1.0
    enabled: bool = True


@dataclass
class CandidateMatch:
    candidate_id: str
    name: str
    email: str
    university: str
    course: str
    degree_type: str
    role_applied: str
    cv_drive_url: str
    cv_local_path: str | None
    tools_comfortable: str
    hardware_stacks: str
    best_project_name: str
    rating_programming: int | None
    rating_embedded: int | None
    rating_backend: int | None
    rating_problem_solving: int | None
    score_final: float | None
    office_hours_ok: bool | None
    start_date_text: str

    total_score: float = 0.0
    matched_tags: list[dict] = field(default_factory=list)
    per_filter_scores: dict[str, float] = field(default_factory=dict)


_embedder: SentenceTransformer | None = None
_chroma_collection = None

# In-memory expansion cache — avoids re-calling the LLM for the same term.
_expansion_cache: dict[str, list[str]] = {}
_expansion_lock = threading.Lock()


def get_embedder() -> SentenceTransformer:
    global _embedder
    if _embedder is None:
        _embedder = SentenceTransformer(settings.embedding_model)
    return _embedder


def get_collection():
    global _chroma_collection
    if _chroma_collection is None:
        client = chromadb.PersistentClient(path=settings.chroma_db_path)
        _chroma_collection = client.get_or_create_collection(
            name="candidates",
            metadata={"hnsw:space": "cosine"},
        )
    return _chroma_collection


# ── Query expansion ────────────────────────────────────────────────────────────

def _call_llm_expand(term: str) -> list[str]:
    """Ask the local LLM for synonym phrasings of a filter term."""
    try:
        import ollama as ollama_client
        resp = ollama_client.generate(
            model=settings.ollama_model,
            prompt=(
                f'You are helping search CVs. Generate 5 alternative phrasings for the filter term: "{term}"\n'
                "These should be synonyms, related concepts, or different ways candidates write about this.\n"
                "Return ONLY a JSON array of strings with no explanation.\n"
                f'Example for "work experience": '
                '["employment history", "professional experience", "job roles", '
                '"industrial training", "worked at company"]\n'
                f'Now for "{term}": '
            ),
            options={"temperature": 0.3},
        )
        raw = resp.get("response", "").strip()
        start, end = raw.find("["), raw.rfind("]")
        if start != -1 and end > start:
            expansions = json.loads(raw[start : end + 1])
            valid = [e for e in expansions if isinstance(e, str) and e.strip()]
            return [term] + valid[:5]
    except Exception as e:
        print(f"  [expansion] LLM call failed for '{term}': {e}")
    return [term]


def get_query_expansions(term: str) -> list[str]:
    """Return expanded query variants for a term (cached, LLM-powered if configured)."""
    if settings.source_tag_llm != "ollama":
        return [term]
    with _expansion_lock:
        if term not in _expansion_cache:
            print(f"  [expansion] Expanding '{term}' via {settings.ollama_model}…")
            _expansion_cache[term] = _call_llm_expand(term)
            print(f"  [expansion] → {_expansion_cache[term]}")
        return _expansion_cache[term]


# ── Main search ────────────────────────────────────────────────────────────────

def search(
    filters: list[FilterTerm],
    session: Session,
    top_k_candidates: int = 50,
    top_k_chunks_per_filter: int = 5,
) -> list[CandidateMatch]:
    """Run weighted multi-filter search and return ranked candidates."""
    active_filters = [f for f in filters if f.enabled and f.term.strip()]
    if not active_filters:
        return _all_candidates(session)

    embedder = get_embedder()
    collection = get_collection()

    # {candidate_id: {filter_term: (best_score, best_snippet)}}
    candidate_filter_scores: dict[str, dict[str, tuple[float, str]]] = defaultdict(dict)

    n_results = min(top_k_chunks_per_filter * top_k_candidates, 500)

    for filt in active_filters:
        # Expand the filter term to multiple query variants
        expanded_terms = get_query_expansions(filt.term)
        query_vecs = embedder.encode(expanded_terms).tolist()

        try:
            results = collection.query(
                query_embeddings=query_vecs,
                n_results=n_results,
                include=["documents", "metadatas", "distances"],
            )
        except Exception:
            continue

        # Aggregate across all expanded query vectors — best score wins per chunk
        # results["ids"] is a list-of-lists (one per query vector)
        chunk_best: dict[str, tuple[float, str, dict]] = {}
        for q_idx in range(len(query_vecs)):
            for chunk_id, dist, doc, meta in zip(
                results["ids"][q_idx],
                results["distances"][q_idx],
                results["documents"][q_idx],
                results["metadatas"][q_idx],
            ):
                similarity = max(0.0, 1.0 - dist)
                existing = chunk_best.get(chunk_id)
                if existing is None or similarity > existing[0]:
                    chunk_best[chunk_id] = (similarity, doc, meta)

        # Map best chunk scores back to candidates
        for chunk_id, (similarity, doc, meta) in chunk_best.items():
            cand_id = meta.get("candidate_id", "")
            if not cand_id:
                continue
            snippet = doc[:200].replace("\n", " ").strip()
            existing = candidate_filter_scores[cand_id].get(filt.term)
            if existing is None or similarity > existing[0]:
                candidate_filter_scores[cand_id][filt.term] = (similarity, snippet)

    if not candidate_filter_scores:
        return []

    # ── Weighted score per candidate ───────────────────────────────────────────
    total_weight = sum(f.weight for f in active_filters)
    candidate_scores: dict[str, float] = {}
    for cand_id, filter_map in candidate_filter_scores.items():
        weighted_sum = sum(
            filter_map.get(filt.term, (0.0, ""))[0] * filt.weight
            for filt in active_filters
        )
        candidate_scores[cand_id] = weighted_sum / total_weight if total_weight > 0 else 0.0

    # ── Rank and fetch from SQLite ─────────────────────────────────────────────
    ranked_ids = sorted(candidate_scores, key=lambda x: candidate_scores[x], reverse=True)[
        :top_k_candidates
    ]
    db_candidates = {
        c.id: c
        for c in session.query(Candidate).filter(Candidate.id.in_(ranked_ids)).all()
    }

    results_out = []
    for cand_id in ranked_ids:
        c = db_candidates.get(cand_id)
        if not c:
            continue

        filter_scores_map = candidate_filter_scores[cand_id]
        matched_tags = []
        per_filter_scores = {}

        for filt in active_filters:
            score, snippet = filter_scores_map.get(filt.term, (0.0, ""))
            per_filter_scores[filt.term] = round(score, 3)
            if score > 0.25:
                matched_tags.append({
                    "filter": filt.term,
                    "score": round(score, 3),
                    "snippet": snippet,
                    "weight": filt.weight,
                })

        results_out.append(CandidateMatch(
            candidate_id=cand_id,
            name=c.name or "",
            email=c.email or "",
            university=c.university or "",
            course=c.course or "",
            degree_type=c.degree_type or "",
            role_applied=c.role_applied or "",
            cv_drive_url=c.cv_drive_url or "",
            cv_local_path=c.cv_local_path,
            tools_comfortable=c.tools_comfortable or "",
            hardware_stacks=c.hardware_stacks or "",
            best_project_name=c.best_project_name or "",
            rating_programming=c.rating_programming,
            rating_embedded=c.rating_embedded,
            rating_backend=c.rating_backend,
            rating_problem_solving=c.rating_problem_solving,
            score_final=c.score_final,
            office_hours_ok=c.office_hours_ok,
            start_date_text=c.start_date_text or "",
            total_score=round(candidate_scores[cand_id], 4),
            matched_tags=matched_tags,
            per_filter_scores=per_filter_scores,
        ))

    return results_out


def _all_candidates(session: Session) -> list[CandidateMatch]:
    """Return all candidates when no filters are active."""
    candidates = (
        session.query(Candidate)
        .order_by(Candidate.score_final.desc().nullslast())
        .all()
    )
    return [
        CandidateMatch(
            candidate_id=c.id,
            name=c.name or "",
            email=c.email or "",
            university=c.university or "",
            course=c.course or "",
            degree_type=c.degree_type or "",
            role_applied=c.role_applied or "",
            cv_drive_url=c.cv_drive_url or "",
            cv_local_path=c.cv_local_path,
            tools_comfortable=c.tools_comfortable or "",
            hardware_stacks=c.hardware_stacks or "",
            best_project_name=c.best_project_name or "",
            rating_programming=c.rating_programming,
            rating_embedded=c.rating_embedded,
            rating_backend=c.rating_backend,
            rating_problem_solving=c.rating_problem_solving,
            score_final=c.score_final,
            office_hours_ok=c.office_hours_ok,
            start_date_text=c.start_date_text or "",
        )
        for c in candidates
    ]
