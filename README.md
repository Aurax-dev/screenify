# CV Screener — ThingsNode Internship

Weighted multi-filter CV screening tool. Embeds Google Form responses + CV PDFs
into a local vector database and lets you search, weight, rank, and save candidate
shortlists — no hard filters, fully soft ranking.

---

## Architecture

```
Google Sheet (form responses)  +  Google Drive (CV PDFs)
              │
              ▼
     backend/ingest/pipeline.py          ← one-time run
     - pdfplumber  → CV text
     - pandas      → form rows
     - sentence-transformers → embeddings (local, free)
     - ChromaDB    → vector store
     - SQLite      → structured metadata
              │
              ▼
     backend/api/main.py  (FastAPI, port 8000)
     - POST /api/search   ← weighted cosine similarity
     - GET  /api/saves    ← saved filter sessions
     - ...
              │
              ▼
     frontend/  (React + Vite, port 4173)
     - Filter panel  (add terms, adjust weights)
     - Candidate cards  (tags, source snippets, drill-down)
     - Saves panel  (save / save-as / load / delete)
```

**Embedding model:** `all-MiniLM-L6-v2` — runs fully locally, ~90 MB RAM, no API cost.

**No LLM needed at query time** — the embedding model handles semantic matching
well enough for all practical filter terms. A local LLM (Ollama + DeepSeek) is
optional and only used for source snippet extraction (Phase 2).

---

## Prerequisites

- Python 3.11+
- Node.js 20+
- A Google Cloud service account with:
  - Google Sheets API enabled
  - Google Drive API enabled
  - The service account email added as a **Viewer** on the form response spreadsheet
  - The service account email added as a **Viewer** on the Drive folder containing CVs

---

## Setup

### 1. Clone and configure

```bash
git clone <repo>
cd cv-screener
```

### 2. Google service account

1. Go to [Google Cloud Console](https://console.cloud.google.com)
2. Create a project → Enable **Google Sheets API** and **Google Drive API**
3. Create a **Service Account** → download the JSON key
4. Place it at `backend/credentials/service_account.json`
5. Share your Google Sheet and Drive folder with the service account email (`...@...iam.gserviceaccount.com`) as **Viewer**

### 3. Backend environment

```bash
cd backend
cp .env.example .env
```

Edit `.env` and set:
```
GOOGLE_SHEET_ID=<the long ID from your sheet URL>
GOOGLE_DRIVE_FOLDER_ID=<folder ID from Drive URL>
```

### 4. Install backend dependencies

```bash
cd backend
python3 -m venv venv
source venv/bin/activate       # Windows: venv\Scripts\activate
pip install -r requirements.txt
```

### 5. Run ingestion (one-time)

```bash
cd backend
source venv/bin/activate
python -m ingest.pipeline
```

This will:
- Pull all rows from your Google Sheet
- Download each CV PDF from Drive (cached in `data/cvs/`)
- Extract text from each PDF
- Embed everything into ChromaDB
- Store structured metadata in SQLite

For a test run with just the first 5 candidates:
```bash
python -m ingest.pipeline --limit 5
```

To re-embed everything (e.g. after a model change):
```bash
python -m ingest.pipeline --reindex
```

### 6. Start the backend

```bash
cd backend
source venv/bin/activate
uvicorn api.main:app --host 0.0.0.0 --port 8000 --reload
```

### 7. Install and start the frontend

```bash
cd frontend
npm install
npm run dev        # development
# or
npm run build && npm run preview    # production preview
```

Open http://localhost:5173 (dev) or http://localhost:4173 (preview).

---

## Docker Compose (recommended for Contabo)

```bash
# First time only — copy and edit the env file
cp backend/.env.example backend/.env
# (edit GOOGLE_SHEET_ID, GOOGLE_DRIVE_FOLDER_ID)

# Place your service account key:
# backend/credentials/service_account.json

# Build and start
docker compose up -d --build

# Run ingestion inside the container
docker compose exec backend python -m ingest.pipeline

# Logs
docker compose logs -f backend
docker compose logs -f frontend
```

Access at http://your-server-ip:4173

---

## PM2 (alternative to Docker)

```bash
# Install pm2 globally if needed
npm install -g pm2

# From the cv-screener/ root:
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup   # follow the printed command to enable auto-start
```

---

## Using the App

### Adding filters

- Type any term in the filter input (e.g. `Python`, `IoT experience`, `Docker`)
- Or click a Quick Add chip
- Each filter gets a **weight slider** (0.0–2.0):
  - `0.0` — effectively ignored
  - `1.0` — normal importance (default)
  - `2.0` — critical requirement
- Toggle the green dot to enable/disable a filter without removing it

### Reading results

- Candidates are ranked by **weighted cosine similarity** — no hard cutoffs
- The **%** score is the weighted average across all enabled filters
- **Coloured tags** show which filters matched — click a tag to see the source snippet
- The smaller grey number (if shown) is the original reviewer score from the spreadsheet
- Click **▾** to expand: full skill ratings, tools list, hardware, all filter scores

### Saving sessions

- Click **Save** to overwrite the current session, or **Save As** to create a new one
- Saved sessions store the filter weights + ordered candidate list
- Click a saved session in the right panel to restore it (re-runs the search with those filters)

---

## Column mapping

The ingestion pipeline maps Google Sheet column headers to internal fields via
`COL_MAP` in `backend/ingest/pipeline.py`. If your sheet has different column
names, update that dictionary.

---

## Phase 2 features (not yet built)

- **LLM-powered ingestion profiles**: structured extraction (project count, years experience, etc.)
- **Source snippet extraction**: Ollama/DeepSeek finds the exact sentence matching each filter
- **Multi-user auth**: JWT-based login, per-user saved sessions
- **Share links**: generate a read-only URL for a saved shortlist
- **Periodic sync**: auto-pull new form submissions without full re-ingest

---

## Resource usage (Contabo VPS estimate)

| Component | RAM | Notes |
|---|---|---|
| FastAPI + ChromaDB | ~250 MB | Embedding model loaded once |
| sentence-transformers model | ~90 MB | `all-MiniLM-L6-v2` |
| SQLite | negligible | |
| Vite preview (frontend) | ~30 MB | Serves static build |
| **Total** | **~370 MB** | Well within VPS limits |
