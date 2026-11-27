# Sage GFX CRM

React CRM frontend with a phased backend migration from Express/Prisma to Django REST Framework. The original Express backend is preserved at `legacy_backup/backend`; Django is in `backend/`. React source files and `/api` calls remain in `frontend/`.

## Current status

The Django API is the default target for local frontend development. It currently provides health checks and initial authentication routes; most CRM endpoints are still being migrated. Keep production traffic on the legacy Express API until endpoint and data parity is complete.

## Project structure

```text
frontend/                 Existing React + Vite application
backend/                  Django + DRF migration backend
  config/                 Settings, ASGI, WSGI, project URLs
  apps/                   Authentication, users, clients, work, and CRM modules
    common/               Shared middleware, exceptions, health and API handling
legacy_backup/backend/    Original Express + Prisma backend and tests
google-apps-script/       Content Calendar Google Apps Script
docs/                     Existing architecture and integration documentation
PROJECT_ANALYSIS.md
EXISTING_API_DOCUMENTATION.md
DATABASE_ANALYSIS.md
NODE_TO_DJANGO_MIGRATION_PLAN.md
FEATURE_MIGRATION_CHECKLIST.md
DJANGO_TESTING.md
DJANGO_DEPLOYMENT.md
```

## Run the existing CRM

At the repository root, install npm workspaces once:

```powershell
npm install
```

Create the Django environment once (from the repository root):

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
# Edit .env with a development MySQL clone URL and a random JWT_SECRET.
cd ..
```

Start Django and React in separate terminals:

```powershell
npm run dev:django
npm run dev:frontend
```

Vite proxies `/api` to Django (`http://localhost:8000`) by default. Django needs a valid `backend/.env` with the existing local `sage_crm` database (or a development clone) and a local JWT secret before login can work. The Django authentication tables are unmanaged and are read or written directly; startup never runs migrations.

If you need to run the legacy API for comparison, start `npm run dev:legacy` and set `VITE_API_TARGET=http://localhost:5000` in `frontend/.env.local`. Check `GET http://localhost:8000/api/health` for Django API and database status. When the database is missing or unavailable, Django returns a structured `503 DATABASE_UNAVAILABLE` response rather than a generic 500.

## Run the Django migration API

Use a separately provisioned MySQL development clone. Django rejects database names that do not contain `dev`, `development`, `migration`, or `test`. It does not run schema migrations against the legacy database.

```powershell
cd backend
Copy-Item .env.example .env
# Edit backend/.env: use the development clone and set strong Django/JWT secrets.
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python manage.py check
python manage.py runserver 127.0.0.1:8000
```

To override the API target, set this in `frontend/.env.local`:

```env
VITE_API_TARGET=http://localhost:8000
```

Then run `npm run dev:frontend`. Django currently does not implement all frontend endpoints, so pages beyond the implemented routes will return 404 until their migration is complete.

## Database and safety

The CRM uses MySQL. Existing tables, records, IDs, and Prisma migrations remain under `legacy_backup/backend/prisma`. The Django legacy table mappings are unmanaged; no migration or production database write is part of startup. See [DATABASE_ANALYSIS.md](DATABASE_ANALYSIS.md) and [DJANGO_DEPLOYMENT.md](DJANGO_DEPLOYMENT.md) before configuring a database.

## Verification and migration status

See [DJANGO_TESTING.md](DJANGO_TESTING.md) for checks and [FEATURE_MIGRATION_CHECKLIST.md](FEATURE_MIGRATION_CHECKLIST.md) for endpoint/feature status. Do not consider the backend migration complete until all endpoint behavior has been compared on an isolated database clone and rollback has been exercised.
