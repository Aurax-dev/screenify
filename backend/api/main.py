"""
FastAPI backend for CV Screener.

Routes:
  POST /api/search                     — weighted multi-filter search
  GET  /api/candidates/{id}            — full candidate detail
  GET  /api/candidates/{id}/cv-text    — raw CV text (for source viewing)
  POST /api/saves                      — save a filter session + results
  GET  /api/saves                      — list all saved sessions
  GET  /api/saves/{id}                 — load a saved session
  PUT  /api/saves/{id}                 — update (save-as in place)
  DELETE /api/saves/{id}               — delete a saved session
  POST /api/ingest/trigger             — re-run ingestion (admin)
  GET  /api/stats                      — quick stats for the dashboard header
"""

from contextlib import asynccontextmanager
from datetime import datetime
from typing import Optional
import asyncio

from fastapi import FastAPI, HTTPException, Depends, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy.orm import Session

from db.models import init_db, get_session, Candidate, SavedResult, SavedResultCandidate
from db.config import settings
from api.search_engine import search, FilterTerm, get_embedder, get_collection


# ── App lifecycle ──────────────────────────────────────────────────────────────

engine = None

@asynccontextmanager
async def lifespan(app: FastAPI):
    global engine
    engine = init_db()
    # Warm up embedding model in background
    loop = asyncio.get_event_loop()
    await loop.run_in_executor(None, get_embedder)
    await loop.run_in_executor(None, get_collection)
    print("✅ CV Screener API ready")
    yield
    print("👋 Shutting down")


app = FastAPI(title="CV Screener API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_db() -> Session:
    session = get_session(engine)
    try:
        yield session
    finally:
        session.close()


# ── Pydantic schemas ───────────────────────────────────────────────────────────

class FilterTermIn(BaseModel):
    term: str
    weight: float = 1.0
    enabled: bool = True


class SearchRequest(BaseModel):
    filters: list[FilterTermIn]
    top_k: int = 50


class MatchedTag(BaseModel):
    filter: str
    score: float
    snippet: str
    weight: float


class CandidateCard(BaseModel):
    candidate_id: str
    name: str
    email: str
    university: str
    course: str
    degree_type: str
    role_applied: str
    cv_drive_url: str
    tools_comfortable: str
    hardware_stacks: str
    best_project_name: str
    rating_programming: Optional[int]
    rating_embedded: Optional[int]
    rating_backend: Optional[int]
    rating_problem_solving: Optional[int]
    score_final: Optional[float]
    office_hours_ok: Optional[bool]
    start_date_text: str
    total_score: float
    matched_tags: list[MatchedTag]
    per_filter_scores: dict[str, float]


class SearchResponse(BaseModel):
    results: list[CandidateCard]
    total: int
    filters_used: int


class SaveRequest(BaseModel):
    name: str
    description: Optional[str] = None
    filters_snapshot: list[dict]
    candidate_ids_ordered: list[str]
    score_map: dict[str, float] = {}
    tag_map: dict[str, list[str]] = {}


class SaveSummary(BaseModel):
    id: str
    name: str
    description: Optional[str]
    candidate_count: int
    created_at: str
    updated_at: str


class SaveDetail(SaveSummary):
    filters_snapshot: list[dict]
    candidate_ids_ordered: list[str]


# ── Search ─────────────────────────────────────────────────────────────────────

@app.post("/api/search", response_model=SearchResponse)
def search_candidates(req: SearchRequest, db: Session = Depends(get_db)):
    filter_terms = [
        FilterTerm(term=f.term, weight=f.weight, enabled=f.enabled)
        for f in req.filters
    ]
    matches = search(filter_terms, db, top_k_candidates=req.top_k)
    cards = [
        CandidateCard(
            candidate_id=m.candidate_id,
            name=m.name,
            email=m.email,
            university=m.university,
            course=m.course,
            degree_type=m.degree_type,
            role_applied=m.role_applied,
            cv_drive_url=m.cv_drive_url,
            tools_comfortable=m.tools_comfortable,
            hardware_stacks=m.hardware_stacks,
            best_project_name=m.best_project_name,
            rating_programming=m.rating_programming,
            rating_embedded=m.rating_embedded,
            rating_backend=m.rating_backend,
            rating_problem_solving=m.rating_problem_solving,
            score_final=m.score_final,
            office_hours_ok=m.office_hours_ok,
            start_date_text=m.start_date_text,
            total_score=m.total_score,
            matched_tags=[MatchedTag(**t) for t in m.matched_tags],
            per_filter_scores=m.per_filter_scores,
        )
        for m in matches
    ]
    return SearchResponse(results=cards, total=len(cards), filters_used=len([f for f in req.filters if f.enabled]))


# ── Candidate detail ───────────────────────────────────────────────────────────

@app.get("/api/candidates/{candidate_id}")
def get_candidate(candidate_id: str, db: Session = Depends(get_db)):
    c = db.query(Candidate).filter(Candidate.id == candidate_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Candidate not found")
    return {
        "id": c.id,
        "name": c.name,
        "email": c.email,
        "phone": c.phone,
        "university": c.university,
        "course": c.course,
        "degree_type": c.degree_type,
        "role_applied": c.role_applied,
        "tech_interests": c.tech_interests,
        "motivation": c.motivation,
        "best_project_name": c.best_project_name,
        "best_project_challenge": c.best_project_challenge,
        "tools_comfortable": c.tools_comfortable,
        "hardware_stacks": c.hardware_stacks,
        "career_vision": c.career_vision,
        "skills_to_develop": c.skills_to_develop,
        "project_problem": c.project_problem,
        "project_contribution": c.project_contribution,
        "start_date_text": c.start_date_text,
        "office_hours_ok": c.office_hours_ok,
        "ratings": {
            "problem_solving": c.rating_problem_solving,
            "programming": c.rating_programming,
            "uiux": c.rating_uiux,
            "backend": c.rating_backend,
            "database": c.rating_database,
            "cloud": c.rating_cloud,
            "embedded": c.rating_embedded,
            "circuit": c.rating_circuit,
            "communication": c.rating_communication,
            "teamwork": c.rating_teamwork,
            "debugging": c.rating_debugging,
            "git": c.rating_git,
        },
        "scores": {
            "career": c.score_career,
            "experience": c.score_experience,
            "tech": c.score_tech,
            "final": c.score_final,
        },
        "remarks": c.remarks,
        "cv_drive_url": c.cv_drive_url,
        "ingested_at": c.ingested_at.isoformat() if c.ingested_at else None,
    }


@app.get("/api/candidates/{candidate_id}/cv-text")
def get_cv_text(candidate_id: str, db: Session = Depends(get_db)):
    c = db.query(Candidate).filter(Candidate.id == candidate_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Candidate not found")
    return {"candidate_id": candidate_id, "name": c.name, "cv_text": c.cv_text or ""}


# ── Saved sessions ─────────────────────────────────────────────────────────────

@app.post("/api/saves", response_model=SaveDetail)
def create_save(req: SaveRequest, db: Session = Depends(get_db)):
    save = SavedResult(
        name=req.name,
        description=req.description,
        filters_snapshot=req.filters_snapshot,
        candidate_ids_ordered=req.candidate_ids_ordered,
    )
    db.add(save)
    db.flush()

    for rank, cid in enumerate(req.candidate_ids_ordered):
        jt = SavedResultCandidate(
            saved_result_id=save.id,
            candidate_id=cid,
            rank=rank,
            score_snapshot=req.score_map.get(cid),
            matched_tags=req.tag_map.get(cid, []),
        )
        db.add(jt)

    db.commit()
    db.refresh(save)
    return _save_to_detail(save)


@app.get("/api/saves", response_model=list[SaveSummary])
def list_saves(db: Session = Depends(get_db)):
    saves = db.query(SavedResult).order_by(SavedResult.updated_at.desc()).all()
    return [_save_to_summary(s) for s in saves]


@app.get("/api/saves/{save_id}", response_model=SaveDetail)
def get_save(save_id: str, db: Session = Depends(get_db)):
    s = db.query(SavedResult).filter(SavedResult.id == save_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Saved session not found")
    return _save_to_detail(s)


@app.put("/api/saves/{save_id}", response_model=SaveDetail)
def update_save(save_id: str, req: SaveRequest, db: Session = Depends(get_db)):
    s = db.query(SavedResult).filter(SavedResult.id == save_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Saved session not found")
    s.name = req.name
    s.description = req.description
    s.filters_snapshot = req.filters_snapshot
    s.candidate_ids_ordered = req.candidate_ids_ordered
    s.updated_at = datetime.utcnow()

    # Rebuild join table
    db.query(SavedResultCandidate).filter(
        SavedResultCandidate.saved_result_id == save_id
    ).delete()
    for rank, cid in enumerate(req.candidate_ids_ordered):
        jt = SavedResultCandidate(
            saved_result_id=save_id,
            candidate_id=cid,
            rank=rank,
            score_snapshot=req.score_map.get(cid),
            matched_tags=req.tag_map.get(cid, []),
        )
        db.add(jt)

    db.commit()
    db.refresh(s)
    return _save_to_detail(s)


@app.delete("/api/saves/{save_id}")
def delete_save(save_id: str, db: Session = Depends(get_db)):
    s = db.query(SavedResult).filter(SavedResult.id == save_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Not found")
    db.delete(s)
    db.commit()
    return {"deleted": True}


# ── Stats ──────────────────────────────────────────────────────────────────────

@app.get("/api/stats")
def get_stats(db: Session = Depends(get_db)):
    total = db.query(Candidate).count()
    indexed = db.query(Candidate).filter(Candidate.chroma_indexed == True).count()
    roles = db.query(Candidate.role_applied).distinct().all()
    saves_count = db.query(SavedResult).count()
    return {
        "total_candidates": total,
        "indexed_candidates": indexed,
        "saves_count": saves_count,
        "roles": [r[0] for r in roles if r[0]],
    }


# ── Ingest trigger ─────────────────────────────────────────────────────────────

ingestion_status = {"running": False, "last_run": None, "message": ""}

@app.post("/api/ingest/trigger")
async def trigger_ingest(background_tasks: BackgroundTasks, reindex: bool = False):
    if ingestion_status["running"]:
        return {"status": "already_running", "message": "Ingestion already in progress"}

    def _run():
        from ingest.pipeline import run_ingestion
        ingestion_status["running"] = True
        ingestion_status["message"] = "Running..."
        try:
            run_ingestion(reindex=reindex)
            ingestion_status["message"] = "Completed successfully"
        except Exception as e:
            ingestion_status["message"] = f"Error: {e}"
        finally:
            ingestion_status["running"] = False
            ingestion_status["last_run"] = datetime.utcnow().isoformat()

    background_tasks.add_task(_run)
    return {"status": "started", "message": "Ingestion triggered in background"}


@app.get("/api/ingest/status")
def ingest_status():
    return ingestion_status


# ── Helpers ────────────────────────────────────────────────────────────────────

def _save_to_summary(s: SavedResult) -> SaveSummary:
    return SaveSummary(
        id=s.id,
        name=s.name,
        description=s.description,
        candidate_count=len(s.candidate_ids_ordered or []),
        created_at=s.created_at.isoformat(),
        updated_at=s.updated_at.isoformat(),
    )


def _save_to_detail(s: SavedResult) -> SaveDetail:
    return SaveDetail(
        id=s.id,
        name=s.name,
        description=s.description,
        candidate_count=len(s.candidate_ids_ordered or []),
        created_at=s.created_at.isoformat(),
        updated_at=s.updated_at.isoformat(),
        filters_snapshot=s.filters_snapshot,
        candidate_ids_ordered=s.candidate_ids_ordered,
    )
