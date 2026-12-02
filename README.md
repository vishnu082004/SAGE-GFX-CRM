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
google-apps-script/content-calendar/README.md  Apps Script setup and contracts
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

Start the frontend from the repository root:

```powershell
npm run dev
```

The development launcher reuses a healthy API or starts Django with `backend/start-crm.ps1`, waits for `/api/health` to confirm the database is connected, and then starts Vite. If Django fails, it still starts Vite so the login page can display a connection message and retry. Open the printed Vite URL. Vite proxies `/api` to `http://127.0.0.1:8000` by default; `VITE_API_TARGET` can override it in the shell or `frontend/.env.local`.

When opening this folder in VS Code, the two folder-open tasks in `.vscode/tasks.json` start the backend and frontend automatically. On first open, VS Code may ask whether to allow automatic tasks; trust the workspace and allow its automatic tasks. The backend runs in its own dedicated task terminal. The startup script uses `backend/.venv`, loads `backend/.env`, performs Django checks and a read-only `SELECT 1`, and never runs migrations or initializes records.

The current settings use MySQL only when `CRM_DATABASE_URL` is configured in `backend/.env`. Without it, Django uses `backend/sage_crm_dev.sqlite3`. The inspected local configuration currently selects SQLite and successfully connects to that file. To use a MySQL development clone, set `CRM_DATABASE_URL` to that isolated clone's URL and retain the required `JWT_SECRET` and `DJANGO_SECRET_KEY` values. The settings intentionally reject the protected production `sage_crm` database name.

If you need to run the legacy API for comparison, start `npm run dev:legacy` and set `VITE_API_TARGET=http://localhost:5000` in `frontend/.env.local`. Check `GET http://localhost:8000/api/health` for Django API and database status. When the database is missing or unavailable, Django returns a structured `503 DATABASE_UNAVAILABLE` response rather than a generic 500.

## Run the Django migration API

Use a separately provisioned MySQL development clone. Django rejects database names that do not contain `dev`, `development`, `migration`, or `test`. It does not run schema migrations against the legacy database.

```powershell
cd backend
# Only if backend/.env does not exist: Copy-Item .env.example .env
# Set CRM_DATABASE_URL to an isolated MySQL clone; set JWT_SECRET and DJANGO_SECRET_KEY.
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
.\start-crm.ps1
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
