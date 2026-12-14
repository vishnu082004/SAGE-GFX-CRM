# Django Migration Testing

## Safety boundary

Run database-backed checks only against a separately provisioned MySQL clone named with `dev`, `development`, `migration`, or `test`. Set `DATABASE_URL` in `backend/.env` to that clone. Django refuses other database names and does not own/migrate the legacy tables. Never run these checks against production.

## Local setup and checks

From `backend/`, activate its virtual environment and install `requirements.txt` as described in the root README. Configure a non-placeholder `JWT_SECRET` (32+ characters) before starting Django.

```powershell
python manage.py check
python manage.py test apps.common apps.authentication
python manage.py shell -c "from django.test import Client; c=Client(); print(c.get('/api/health', HTTP_HOST='localhost').json())"
```

The no-database health check should return `api: ok` and `database: disconnected`. With a development clone, it should report `connected`. The database-free Django tests cover API health/404 envelopes, login validation, bcrypt `$2a$` verification, and JWT claim compatibility. Authentication routes that access legacy rows have not yet been end-to-end verified against MySQL.

## Existing Express behavior reference

The legacy API and its integration tests remain at `legacy_backup/backend`. Run its suites only against the configured test/development database and read each suite's setup/cleanup behavior first:

```powershell
npm run test:auth --workspace sage-crm-backend
npm run test:team --workspace sage-crm-backend
npm run test:work --workspace sage-crm-backend
```

## Parity checklist

For each route, compare Express and Django on equivalent isolated DB clones: method/path, auth roles, validation, response fields/types/status, filters/sort/paging, writes, audit rows, notifications, and generated files. Include multi-step workflows and verify original IDs and row counts remain intact. Record test evidence in `FEATURE_MIGRATION_CHECKLIST.md`; an HTTP 200 alone is not parity.

No full Django feature parity suite exists yet. Do not mark incomplete modules complete.
