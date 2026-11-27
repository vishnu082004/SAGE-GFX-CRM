# Sage GFX CRM Django backend

## Local setup

The new backend uses an isolated SQLite database at `backend/sage_crm_dev.sqlite3` by default. It never reads the legacy `DATABASE_URL`; this keeps the existing MySQL `sage_crm` database untouched. Django migrations create the 19 CRM tables in the new database.

From the project root, open a PowerShell terminal and run:

```powershell
& .\backend\start-crm.ps1
```

On first start, the script applies migrations, creates the standard CRM roles and departments, and prompts you to create the first administrator. The password is entered without being echoed. Start the React app in a second terminal:

```powershell
npm run dev
```

Vite runs on `http://localhost:5173` and proxies `/api` to Django on `http://127.0.0.1:8000`. Verify the API and database at `http://localhost:5173/api/health`.

## Optional MySQL for the new CRM

To use MySQL, create a separate empty database (for example `sage_crm_dev`) and set `CRM_DATABASE_URL` in `backend/.env`. Do not use the legacy `sage_crm` database name. Then run `python manage.py migrate` from `backend` to create the new tables. Password characters in the URL must be percent-encoded.

## Commands

```powershell
.\.venv\Scripts\python.exe manage.py check
.\.venv\Scripts\python.exe manage.py test
.\.venv\Scripts\python.exe manage.py initialize_crm --reference-data-only
```

Use `python manage.py initialize_crm` to create roles, departments, and (if one does not exist) the first administrator.
