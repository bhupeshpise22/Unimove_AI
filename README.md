# UniMove AI — Intelligent Urban Mobility Platform

**Your city. Your journey.**

UniMove AI is a multimodal urban mobility intelligence platform (Pune pilot city, multi-city extensible) combining walking, PMPML bus, Pune Metro, suburban/Indian Railways, auto-rickshaws, cabs, and bike taxis with deadline-aware planning, 12 intelligence modules, and user-confirmed missed-connection recovery.

It ships as a **mobile-first responsive Web App** (`web/`) paired with a **FastAPI backend** (`backend/`), verified Pune CSV pilot datasets (`backend/data/pune/`), and an Admin Operations & Replay Portal (`/admin`). *(PostgreSQL/PostGIS runtime persistence was omitted per request; the application runs immediately using the verified Pune datasets and in-memory state store.)*

## Documentation

- [System Architecture & Design System](docs/ARCHITECTURE.md)
- [Database Design (PostgreSQL + PostGIS Target Schema)](docs/DATABASE_DESIGN.md)
- [API Contracts (`/api/v1`)](docs/API_CONTRACTS.md)
- [Implementation Plan & Phase Checklists](docs/IMPLEMENTATION_PLAN.md)

## Quick Start

### 1. Start the FastAPI Backend (`:8000`)

```powershell
cd backend
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
```

- Swagger API Docs: http://127.0.0.1:8000/docs
- Admin Dataset & Replay Portal: http://127.0.0.1:8000/admin

### 2. Start the Web App (`:5173`)

```powershell
cd web
npm run dev -- --host 127.0.0.1 --port 5173
```

Open http://127.0.0.1:5173/ in your browser. *(In production, after `npm run build`, FastAPI automatically serves `web/dist` directly on port `8000`.)*

## Verification

```powershell
# Backend lint + unit & integration tests
cd backend
.\.venv\Scripts\ruff.exe check app tests
.\.venv\Scripts\pytest.exe -v

# Web tests + TypeScript & Vite production build
cd ..\web
npm test
npm run build
```

## Docker Deployment (Single-Container Web + FastAPI)

```powershell
docker build -t unimove-ai .
docker run -p 8000:8000 unimove-ai
```
