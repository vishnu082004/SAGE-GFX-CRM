# Project Analysis

## Scope and inspection basis

This repository is the existing Sage GFX CRM. The React application is in `frontend/`, the Django migration API is in `backend/`, the original Express API and Prisma migrations are preserved in `legacy_backup/backend/`, and the Google Apps Script integration is in `google-apps-script/content-calendar/`. The database is MySQL. No live database was queried for this analysis. The working tree contains pre-existing, uncommitted changes; preserve them during migration.

Inspected source inventory includes all frontend pages, components, contexts, routes, hooks, API service modules and tests; Express app/config, route/controller/service/validator/middleware/integration modules; Prisma schema and migration SQL; Apps Script files; and existing project documentation. The route-level catalog is in `EXISTING_API_DOCUMENTATION.md`; model/table catalog is in `DATABASE_ANALYSIS.md`.

## Attached ZIP review

The supplied `SageGFX_CRM.zip` contains the same project plus dependency artifacts. Its Markdown files are the CRM README, architecture/progress notes, Google Sheets integration notes, and production-deadline documentation; no `AGENTS.md`, Codex instruction file, or separate migration prompt was present. I treated those files as project references and followed your direct request to analyze/migrate the backend. Hash comparison found 65 of 66 backend source files identical to `legacy_backup/backend`; the one difference is the local database-unavailable error handling added after the login failure diagnosis. The ZIP was read without extracting its environment file or database rows.

## Current architecture

- **Frontend:** React 18, Vite, React Router, Axios, React Hook Form/Zod, Recharts, Lucide. API services use the shared Axios client with `/api` as its base URL. Vite proxies API requests to the local backend.
- **Django backend:** Django + DRF, MySQL connector, legacy-compatible JWT/bcrypt authentication foundation, exact-origin CORS. CRM endpoints are being migrated in `backend/apps/`.
- **Legacy backend:** Node.js/CommonJS, Express, Prisma 5, MySQL, JWT bearer authentication, bcryptjs, Zod validation, rate limiting, Helmet, and exact-origin CORS; retained under `legacy_backup/backend/`.
- **Database:** MySQL, database configured by `DATABASE_URL`; Prisma maps camelCase fields to existing snake_case tables. Existing migration history starts with the initial schema and adds operational features incrementally.
- **External service:** Content Calendar reads/writes through a Google Apps Script web app and Google Sheets; a local MySQL mirror/cache and workflow history support the CRM UI.
- **Background work:** attendance auto-close, notification/deadline sweeps, and content sheet cache warming start after successful DB connection.

## Resulting directory layout

- `frontend/` retains the existing React source and API path contract.
- `backend/config/` contains Django settings, ASGI/WSGI, and project URL configuration.
- `backend/apps/` contains apps aligned to actual Express modules: authentication, users, departments, clients, projects, tasks/production, attendance, content, communications, notifications, activity, dashboard, reports, search, and common.
- `legacy_backup/backend/` preserves the original Express source, Prisma schema/migrations, tests, scripts, package files, and local env file as rollback/reference material.

Only authentication and common API foundation behavior are implemented in Django so far; the other app packages establish the target structure and are not endpoint implementations.

## Existing CRM modules and dependencies

| Module | Main backend areas | Frontend areas | Key dependencies/workflows |
|---|---|---|---|
| Authentication and credentials | Legacy `auth`, auth middleware, user service; Django `apps/authentication` | Login, credential setup, auth context | JWT bearer tokens, bcrypt hashes, single-use hashed invitation/reset tokens, rate limits |
| Users, roles, departments | users/departments routes and services | Employees, Departments, employee forms | role-based and department-manager access; invitation and password setup |
| Clients and services | clients, client service | Clients, Client Detail, ClientForm | client-service joins, project/task/communication associations |
| Projects and membership | projects | Projects, Project Detail, ProjectForm | client, department, members, tasks, communications |
| Tasks and production | tasks, production, work definitions, deadlines | Tasks, Task Detail, TaskForm | assignments, comments, immutable history, revisions, content links, deadline-derived production tasks |
| Attendance | attendance | Attendance, My Attendance, Employee Attendance, AttendanceMonth | sessions, correction/audit semantics, business timezone, weekly-off rules, auto-close worker |
| Content Calendar | content, content workspace, Google Sheets client | ContentCalendar, content forms/views/modals | Google Sheets synchronization, SMM workflow, approvals, revisions, caching, production task creation |
| Dashboard and analytics | dashboard/admin dashboard | Home, AdminDashboard, EmployeeDashboard | scoped counts and summaries over clients, projects, tasks, attendance, content |
| Notifications | notification service/routes | NotificationBell, Notifications | event and scheduled notifications, dedupe, read state |
| Communications | communication service/routes | Communications and forms/views | client/project/content association, communication history, follow-up |
| Activity log | activity service/routes, request context | ActivityLogs | actor/IP, append-oriented audit trail |
| Reports and exports | report and report export services/routes | Reports | filters, aggregates, spreadsheet/PDF exports |
| Search | search service/routes | GlobalSearch | cross-entity search with access scoping |

There is no evidence of separate leads, contacts, companies, or deals modules in the inspected schema/routes/frontend. Do not invent those modules during migration. Live MySQL authentication failed during the read-only inspection attempt, so the available SQL dump is only a pre-migration snapshot and does not establish current live schema.

## Security and data constraints

- API access uses bearer JWT; role and department checks are implemented in middleware and service logic.
- Password hashes are stored in `users.password_hash` using bcryptjs. Django must verify the existing bcrypt encoding and must not reset or rewrite hashes as a side effect of sign-in.
- MySQL schema has restrictive foreign keys for business records, nullable actor links for history, and intentionally append-oriented logs. Django model deletion behavior must not introduce cascades absent from the schema.
- Existing DB settings and credentials belong in environment configuration. The committed example file must contain placeholders only; inspect and rotate any real credentials that may have been placed there.
- Never run `migrate`, `flush`, seed, schema sync, or any write against the configured production database as part of analysis. Django access should initially be read-only against a separate development copy.

## Migration status

The requested analysis documents and Django app structure are in place. Only health and initial authentication endpoints exist in Django; no behavior has yet been certified as equivalent. Preserve Express as the active service until endpoint-by-endpoint parity and database-safe cutover are proven. The staged plan and feature checklist track remaining work.
