# Sage GFX CRM

React 18 + Vite CRM frontend with a full **Django 5 + Django REST Framework** backend (`backend/`) and optional Google Apps Script spreadsheet sync (`google-apps-script/`). The original Express/Prisma backend is preserved for reference under `legacy_backup/backend/`.

## Current status

The Django API (`http://127.0.0.1:8000`) is the active backend for the CRM frontend, implementing all 15 domain modules (`authentication`, `users`, `departments`, `clients`, `leads`, `projects`, `tasks`, `attendance`, `content`, `communications`, `notifications`, `activity`, `dashboard`, `reports`, and `search`) across 25 Django-managed models.

## Project structure

```text
frontend/                 React + Vite application
backend/                  Active Django + DRF backend
  config/                 Settings, ASGI, WSGI, root URLs
  apps/                   15 CRM feature apps
    common/               25 managed models, 12 migrations, health, middleware, seed command
google-apps-script/       Optional Content Calendar & Department Workspace Apps Script
legacy_backup/backend/    Original Express + Prisma backend and test archive
docs/                     Architecture, API mapping, audits, and migration history (docs/migration/)
scripts/                  Local development launcher (dev-crm.mjs)
```

## Run the CRM

 At the repository root, install npm dependencies once:

```powershell
npm install
```

Create and initialize the Django environment once (from the repository root):

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
.\.venv\Scripts\python.exe manage.py migrate --noinput
.\.venv\Scripts\python.exe manage.py initialize_crm
cd ..
```

Start both API and frontend from the repository root:

```powershell
npm run dev
```

`scripts/dev-crm.mjs` checks `/api/health`, starts Django via `backend/start-crm.ps1` if needed, and starts Vite on `http://localhost:5173` (proxying `/api` to `http://127.0.0.1:8000`).

## Database configuration

- **Default (local dev):** SQLite at `backend/sage_crm_dev.sqlite3` when `CRM_DATABASE_URL` is unset.
- **Isolated MySQL:** Set `CRM_DATABASE_URL` in `backend/.env` to a dedicated database whose name contains `dev`, `development`, `migration`, or `test` (the legacy `sage_crm` database name is intentionally blocked).
- **Seed reference data only:** `.\backend\.venv\Scripts\python.exe .\backend\manage.py initialize_crm --reference-data-only` creates the 3 roles, 5 departments, default services, and 5 department workspace records.

## Verification & docs

- Backend tests: `.\backend\.venv\Scripts\python.exe .\backend\manage.py test apps`
- Frontend tests: `npm test --workspace frontend`
- API & schema docs: [docs/frontend-backend-api-map.md](docs/frontend-backend-api-map.md), [docs/SAGEGFX_CRM_DATABASE_AND_DATA_RELATIONSHIPS.md](docs/SAGEGFX_CRM_DATABASE_AND_DATA_RELATIONSHIPS.md)
- Historical migration docs: `docs/migration/` ([testing](docs/migration/DJANGO_TESTING.md), [deployment](docs/migration/DJANGO_DEPLOYMENT.md), [database analysis](docs/migration/DATABASE_ANALYSIS.md))
