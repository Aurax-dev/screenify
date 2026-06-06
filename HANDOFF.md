# Screenify — Server Setup Handoff

Weighted semantic CV screening tool. Pulls candidate data from Google Sheets + Drive,
embeds everything locally, and serves a React search UI with soft-ranked results.

This document is the complete setup guide for a fresh server deployment.

---

## What's already done (completed on dev machine)

- Full codebase written and tested end-to-end
- 20 candidates ingested locally as a smoke test (confirmed Google connection works)
- Frontend UI built with React + Vite, including a **Sync from Drive** button that
  triggers ingestion and shows live status without needing CLI access
- All code committed and pushed to GitHub: `Aurax-dev/screenify`

---

## Architecture

```
Google Sheets (form responses) + Google Drive (CV PDFs)
              │
              ▼
    backend/ingest/pipeline.py          ← run once, then use UI button
    - pdfplumber  → CV text
    - pandas      → form rows
    - qwen2.5:7b  → structured profile extraction (work_exp_count, skills, …)
    - BAAI/bge-m3 → embeddings (local, 1024-dim, ~2.3 GB)
    - ChromaDB    → 3 doc types per candidate: form / cv_chunks / profile
    - SQLite      → structured metadata + extracted_profile JSON
              │
              ▼
    backend/api/main.py  (FastAPI, port 8000)
    - POST /api/search        ← weighted cosine similarity + query expansion
    - GET  /api/stats
    - POST /api/ingest/trigger ← UI button hits this
    - GET  /api/ingest/status
    - GET/POST/PUT/DELETE /api/saves
              │
              ▼
    frontend/  (React + Vite, port 4173 in preview mode)
```

### Two AI upgrades vs the original design

| Feature | How it works |
|---|---|
| **Query expansion** | At search time, `qwen2.5:7b` generates 5 synonym phrasings per filter term. All are embedded and the best chunk score wins. "Work experience" now also matches "training", "internship", "placement". Results are cached in memory. |
| **LLM profile extraction** | At ingest time, `qwen2.5:7b` reads each CV and outputs a structured JSON (`work_experience_count`, `experience_entries`, `primary_skills`, …). A normalised text description is indexed in ChromaDB as a `profile` doc — vocabulary-independent. |

Both features activate automatically when `SOURCE_TAG_LLM=ollama` is set in `.env`.
Set to `none` to fall back to plain vector similarity (original behaviour).

---

## Server requirements

| Requirement | Minimum | Recommended |
|---|---|---|
| OS | Ubuntu 22.04 | Ubuntu 24.04 |
| CPU | 4 cores | 8 cores |
| RAM | 12 GB | 16 GB |
| Disk | 20 GB free | 40 GB free |
| Python | 3.11+ | 3.12 |
| Node.js | 20+ | 22 |

> **GPU:** Not required. All models run on CPU. Inference will be slower (~10–20s
> per CV for extraction, ~2–5s per query expansion) but fully functional.
> Add a GPU and Ollama will use it automatically with no config changes.

---

## Step-by-step setup

### 1. Clone the repo

```bash
git clone https://github.com/Aurax-dev/screenify.git
cd screenify
```

### 2. Install Ollama + pull models

```bash
# Install Ollama (Linux one-liner)
curl -fsSL https://ollama.com/install.sh | sh

# Start the Ollama daemon (or set it up as a systemd service)
ollama serve &

# Pull the two models — this is the big download step (~7 GB total)
ollama pull qwen2.5:7b        # ~4.7 GB — query expansion + profile extraction
ollama pull BAAI/bge-m3       # not via Ollama — see note below
```

> **Note on bge-m3:** `BAAI/bge-m3` is loaded via `sentence-transformers`, not Ollama.
> It downloads automatically from HuggingFace on first pipeline run (~2.3 GB cached
> to `~/.cache/huggingface/`). No manual pull needed.

### 3. Python backend

```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
```

### 4. Google service account credentials

Place the service account JSON key at:
```
backend/credentials/service_account.json
```

The service account email must have **Viewer** access to:
- The Google Sheet (form responses)
- The Google Drive folder (CV PDFs)

Service account: `cv-screener-bot@project-4a1d695e-6eee-4601-af2.iam.gserviceaccount.com`

### 5. Configure environment

```bash
cp backend/.env.example backend/.env
```

Edit `backend/.env` and set:

```env
GOOGLE_SHEET_ID=1Jjvldr9kr_LUuknnQSistTiwhP4thoxPOVjFjbAbmKI
GOOGLE_DRIVE_FOLDER_ID=1E9SJT5gTsvt6yQ5z-Pz5qKpfB1mLXMGoCCPJxOlNazT1uUNpxTmZNR5CUg04KndHDBE0-ac4

# These are already correct in the template:
EMBEDDING_MODEL=BAAI/bge-m3
SOURCE_TAG_LLM=ollama
OLLAMA_MODEL=qwen2.5:7b
```

### 6. Run the full ingestion

This is the long step: downloads all ~460 CV PDFs, runs LLM extraction on each,
embeds everything with bge-m3. Estimate: **2–4 hours on CPU**.

```bash
cd backend
source venv/bin/activate
PYTHONUTF8=1 python -m ingest.pipeline
```

You can test first with a small batch:
```bash
PYTHONUTF8=1 python -m ingest.pipeline --limit 10
```

After changing the embedding model or wanting a clean slate:
```bash
PYTHONUTF8=1 python -m ingest.pipeline --reindex
```
> `--reindex` drops and recreates the ChromaDB collection, which is required when
> switching between models with different vector dimensions (e.g. 384 → 1024).

### 7. Build the frontend

```bash
cd frontend
npm install
npm run build
```

### 8. Start everything

**Option A — PM2 (recommended)**

```bash
npm install -g pm2
# From repo root:
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup   # follow the printed command
```

**Option B — Manual (for testing)**

```bash
# Terminal 1 — backend
cd backend
source venv/bin/activate
PYTHONUTF8=1 uvicorn api.main:app --host 0.0.0.0 --port 8000

# Terminal 2 — frontend preview
cd frontend
npm run preview   # serves on port 4173
```

Access the app at `http://<server-ip>:4173`

---

## Re-ingestion via the UI

The frontend has a **Sync from Drive** button (top-right of the header) that calls
`POST /api/ingest/trigger` and polls `GET /api/ingest/status` every 3 seconds.
The status message updates live in the header. No CLI access needed for routine syncs.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| `UnicodeEncodeError` on emoji characters | Add `PYTHONUTF8=1` before the python command |
| `403 The caller does not have permission` | Share the Sheet/Drive folder with the service account email as Viewer |
| ChromaDB dimension mismatch on reindex | Run with `--reindex` flag; it drops and recreates the collection |
| Ollama expansion not firing | Check `ollama serve` is running and `OLLAMA_BASE_URL=http://localhost:11434` is set |
| bge-m3 download fails | Check HuggingFace connectivity; model caches to `~/.cache/huggingface/hub/` |
| `httpx` version conflict during pip install | Already fixed in `requirements.txt` (`httpx>=0.27.0,<0.28.0`) |

---

## Environment variable reference

| Variable | Default | Description |
|---|---|---|
| `GOOGLE_SERVICE_ACCOUNT_KEY` | `./credentials/service_account.json` | Path to service account JSON |
| `GOOGLE_SHEET_ID` | — | Sheet ID from URL |
| `GOOGLE_DRIVE_FOLDER_ID` | — | Drive folder ID from URL |
| `EMBEDDING_MODEL` | `BAAI/bge-m3` | sentence-transformers model name |
| `SOURCE_TAG_LLM` | `ollama` | `"ollama"` or `"none"` |
| `OLLAMA_BASE_URL` | `http://localhost:11434` | Ollama server URL |
| `OLLAMA_MODEL` | `qwen2.5:7b` | Model used for expansion + extraction |
| `CV_STORAGE_PATH` | `./data/cvs` | Local PDF cache |
| `CHROMA_DB_PATH` | `./data/chromadb` | ChromaDB persistence dir |
| `SQLITE_DB_PATH` | `./data/screener.db` | SQLite database path |
| `APP_PORT` | `8000` | FastAPI port |
| `CORS_ORIGINS` | `http://localhost:5173,...` | Comma-separated allowed origins |
