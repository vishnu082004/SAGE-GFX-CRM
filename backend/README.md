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

## Content approval and Google Sheets setup

The master calendar, approval submissions, responses, and correction history
are stored in the Django database. Each client submission is recorded by SMM;
the CRM does not send messages to clients. A correction response creates a
linked task and revision record for the assigned department. Reworked content
is submitted back to SMM from the Corrections and Revisions section.

Department workspaces use the existing Apps Script deployment. Set
`GOOGLE_APPS_SCRIPT_URL` and `GOOGLE_APPS_SCRIPT_SECRET` in `backend/.env` to
the existing `/exec` URL and its current shared secret. The new workspace
columns require uploading the repository's Apps Script files to the existing
Google project and publishing a new version. Historical `Graphic Design` and
`Video & Reel Editing` tabs are preserved and are not auto-renamed or imported
into the five active departments.
