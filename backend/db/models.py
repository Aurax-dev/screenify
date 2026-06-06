"""
SQLAlchemy models for candidate metadata + saved filter sets.
ChromaDB holds the vectors; SQLite holds everything structured.
"""

from datetime import datetime
from sqlalchemy import (
    create_engine, Column, String, Integer, Float, Boolean,
    DateTime, Text, JSON, ForeignKey
)
from sqlalchemy.orm import DeclarativeBase, relationship, Session
from sqlalchemy.pool import StaticPool
from .config import settings
import uuid


class Base(DeclarativeBase):
    pass


class Candidate(Base):
    __tablename__ = "candidates"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    # Google Form metadata
    timestamp = Column(DateTime, nullable=True)
    name = Column(String, nullable=False)
    email = Column(String, nullable=True)
    phone = Column(String, nullable=True)
    university = Column(String, nullable=True)
    course = Column(String, nullable=True)
    degree_type = Column(String, nullable=True)          # Undergraduate / Graduate
    role_applied = Column(String, nullable=True)

    # Form free-text fields (raw, for display)
    tech_interests = Column(Text, nullable=True)
    motivation = Column(Text, nullable=True)
    best_project_name = Column(Text, nullable=True)
    best_project_challenge = Column(Text, nullable=True)
    tools_comfortable = Column(Text, nullable=True)      # "Python, Docker, React..."
    hardware_stacks = Column(Text, nullable=True)        # "Arduino, ESP32..."
    career_vision = Column(Text, nullable=True)
    skills_to_develop = Column(Text, nullable=True)
    project_problem = Column(Text, nullable=True)
    project_contribution = Column(Text, nullable=True)
    office_hours_ok = Column(Boolean, nullable=True)
    start_date_text = Column(Text, nullable=True)

    # Self-rated skills (1–5)
    rating_problem_solving = Column(Integer, nullable=True)
    rating_programming = Column(Integer, nullable=True)
    rating_uiux = Column(Integer, nullable=True)
    rating_backend = Column(Integer, nullable=True)
    rating_database = Column(Integer, nullable=True)
    rating_cloud = Column(Integer, nullable=True)
    rating_embedded = Column(Integer, nullable=True)
    rating_circuit = Column(Integer, nullable=True)
    rating_communication = Column(Integer, nullable=True)
    rating_teamwork = Column(Integer, nullable=True)
    rating_debugging = Column(Integer, nullable=True)
    rating_git = Column(Integer, nullable=True)

    # Existing scores (if reviewer already scored some)
    score_career = Column(Float, nullable=True)
    score_experience = Column(Float, nullable=True)
    score_tech = Column(Float, nullable=True)
    score_final = Column(Float, nullable=True)
    remarks = Column(Text, nullable=True)

    # CV file info
    cv_drive_url = Column(String, nullable=True)
    cv_drive_file_id = Column(String, nullable=True)
    cv_local_path = Column(String, nullable=True)
    cv_text = Column(Text, nullable=True)                # full extracted text

    # Ingestion state
    ingested_at = Column(DateTime, default=datetime.utcnow)
    chroma_indexed = Column(Boolean, default=False)

    # Phase 2: extracted JSON profile (LLM-generated)
    extracted_profile = Column(JSON, nullable=True)

    saved_results = relationship("SavedResult", secondary="saved_result_candidates", back_populates="candidates")


class SavedResult(Base):
    """
    A saved filter session — user can save their current filter state + results.
    Phase 1: single user, no owner_id. Phase 2: add owner_id FK.
    """
    __tablename__ = "saved_results"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    name = Column(String, nullable=False)               # "IoT Batch June 2026"
    description = Column(Text, nullable=True)
    filters_snapshot = Column(JSON, nullable=False)     # [{term, weight, enabled}, ...]
    candidate_ids_ordered = Column(JSON, nullable=False) # [id, id, ...] in ranked order
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Phase 2: owner_id = Column(String, ForeignKey("users.id"), nullable=True)

    candidates = relationship("Candidate", secondary="saved_result_candidates", back_populates="saved_results")


class SavedResultCandidate(Base):
    """Join table — preserves the ranked order and per-candidate score snapshot."""
    __tablename__ = "saved_result_candidates"

    saved_result_id = Column(String, ForeignKey("saved_results.id"), primary_key=True)
    candidate_id = Column(String, ForeignKey("candidates.id"), primary_key=True)
    rank = Column(Integer, nullable=False)
    score_snapshot = Column(Float, nullable=True)
    matched_tags = Column(JSON, nullable=True)          # ["Python", "IoT", ...]


def get_engine():
    return create_engine(
        f"sqlite:///{settings.sqlite_db_path}",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )


def init_db():
    engine = get_engine()
    Base.metadata.create_all(engine)
    return engine


def get_session(engine) -> Session:
    return Session(engine)
