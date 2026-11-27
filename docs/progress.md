# SAGE CRM — Development Progress Log

## Phase 1 — Project Foundation ✅ Complete

**Date:** 2026-09-15

### Files created
- `legacy_backup/backend/package.json`, `legacy_backup/backend/.env.example`
- `legacy_backup/backend/prisma/schema.prisma` (datasource + generator only)
- `legacy_backup/backend/src/config/env.js`, `legacy_backup/backend/src/config/database.js`
- `legacy_backup/backend/src/middleware/errorHandler.js`
- `legacy_backup/backend/src/routes/index.js` (health check route)
- `legacy_backup/backend/src/app.js` (Express entrypoint)
- `frontend/package.json`, `frontend/vite.config.js`, `frontend/index.html`
- `frontend/src/main.jsx`, `frontend/src/App.jsx`
- `frontend/src/layouts/AppLayout.jsx`
- `frontend/src/pages/Home.jsx`
- `frontend/src/services/api.js`
- `frontend/src/styles/theme.css` (brand color tokens, light/dark CSS variables)
- `.gitignore`, `README.md`
- `google-apps-script/content-calendar/README.md` (placeholder)
- `docs/architecture.md`, `docs/progress.md` (this file)
- Empty module folders scaffolded per the master prompt's architecture
  (controllers, services, repositories, validators, utils, integrations/googleSheets
  on the backend; components, hooks, context, constants, routes, assets on the frontend)
  so later phases have a consistent place to land code.

### Files modified
- None — greenfield project, nothing pre-existing was found at inspection time.

### Dependencies declared (not yet installed in this environment — see note below)
**Backend:** express, @prisma/client, prisma, jsonwebtoken, bcryptjs, cors, helmet,
express-rate-limit, dotenv, zod, nodemon (dev)
**Frontend:** react, react-dom, react-router-dom, axios, react-hook-form,
@hookform/resolvers, zod, recharts, lucide-react, vite, @vitejs/plugin-react (dev)

### Database setup
- Prisma configured against MySQL via `DATABASE_URL`.
- Schema intentionally left empty of models — full ER design is Phase 2 scope,
  not Phase 1, per the master prompt.
- `prisma generate` / `prisma validate` are safe to run now; `prisma migrate dev`
  is deferred to Phase 2 since there's nothing to migrate yet.

### Testing performed
⚠️ **Important limitation:** this scaffold was generated in a sandboxed
environment with no network access and no MySQL server, so `npm install`,
`npm run dev` (both apps), and a live Prisma↔MySQL connection could **not**
be executed or verified here. What was checked:
- Folder structure matches the master prompt's architecture exactly.
- All files are syntactically consistent (correct imports/exports, matching
  route/module names, consistent env variable names between `.env.example`,
  `config/env.js`, and `schema.prisma`).
- Manual code review for the full request chain: React → Axios (`/api/health`)
  → Express route → Prisma `SELECT 1` → JSON response back to the UI.

**You will need to run these verification steps yourself** (see root `README.md`,
section "Verify manually"):
1. `npm install` at the repository root, then `npm run dev:legacy` (original Express + Prisma backend)
2. `curl http://localhost:5000/api/health` → expect `"database": "connected"`
3. `cd frontend && npm install && npm run dev` → open the app, confirm the
   "Backend connection check" card shows `API: ok` / `Database: connected`
4. Confirm no errors in either terminal or the browser console

### Known issues
- None found in code review. Cannot rule out environment-specific issues
  (Node version mismatches, MySQL auth plugin differences, Windows path
  quirks) until you run the steps above on your machine.
- `prisma migrate dev` was not run (nothing to migrate yet — see above).

### Next recommended phase
**Phase 2 — MySQL Database:** implement the full Prisma schema (all 19+
models from the architecture doc), relationships, indexes, and run the
first migration.

Do NOT start Phase 2 until you've confirmed the Phase 1 verification steps
above pass on your machine.

---

## Phase 2 — MySQL Database ✅ Complete

**Date:** 2026-09-15

> Note: `architecture.md` §8 lists Phase 2 as "Auth & Users". The actual
> instruction re-ordered it: Phase 2 is the **database layer only**. No auth,
> no business endpoints, no frontend work was done here.

### Files created
- `legacy_backup/backend/prisma/migrations/20260915121818_phase2_initial_schema/migration.sql`
  (477 lines — 18 tables, 39 foreign keys, 13 unique constraints, 89 indexes)

### Files modified
- `legacy_backup/backend/prisma/schema.prisma` — replaced the Phase 1 placeholder model with
  the full data model (18 models + 11 enums), implemented from `architecture.md` §3.2.

### Pre-existing issues fixed before Phase 2 could start
- `@prisma/client` was never generated (the installed copy was still the
  uninitialized stub), because Prisma 5 refuses to generate from a model-less
  schema. Resolved by this phase's schema.
- `legacy_backup/backend/.env` `DATABASE_URL` pointed at database `MySQL80` (the Windows
  *service* name) and carried an unencoded `@` in the password. Corrected to
  `sage_crm` with the password percent-encoded (`%40`). Backup at `.env.bak`.

### Models implemented (18)
`Role`, `Department`, `User`, `Attendance`, `Client`, `Service`, `ClientService`,
`Project`, `ProjectMember`, `Task`, `TaskComment`, `TaskHistory`, `Content`,
`ContentHistory`, `Revision`, `Communication`, `Notification`, `ActivityLog`

### Enums implemented (11)
`UserStatus`, `AttendanceSessionStatus`, `ClientStatus`, `Priority`,
`ProjectStatus`, `TaskStatus`, `ContentStatus`, `ApprovalStatus`,
`RevisionStatus`, `CommunicationType`, `NotificationType`

### Cascade policy
- **Restrict** — business data that must not disappear silently:
  `users.role_id`, `projects.client_id`, `client_services.service_id`.
- **Cascade** — rows meaningless without their parent: attendance, project
  members, client services (from client), task comments/history,
  content history, revisions, notifications, communications (from client).
- **SetNull** — optional "who/where" pointers, so audit trails and work items
  survive a user/department/project being removed: every `created_by`,
  `changed_by`, `assignee_id`, `added_by`, `department_id`, `activity_logs.user_id`.
- **NoAction** — `tasks.parent_task_id` (MySQL cannot cascade a table into itself).
- `activity_logs` is intentionally *not* FK-linked to the entity it describes
  (`entity_type` + `entity_id`), so log rows outlive the records they reference.

### Testing performed (all passed, against live MySQL 8)
1. `npx prisma validate` → schema valid.
2. `npx prisma migrate dev` → migration applied cleanly to an empty `sage_crm`.
3. `npx prisma migrate status` → "Database schema is up to date!"
4. `npx prisma migrate diff` → "No difference detected" (no drift).
5. Live CRUD across the full relational chain
   (role → department → user → client → service → project → task → subtask)
   plus every child table.
6. Constraint enforcement verified: unique username, unique `sheet_row_id`,
   composite unique `(client_id, service_id)`, invalid FK rejected (P2003),
   and `onDelete: Restrict` blocking deletion of a client that still has projects.
7. Nested `include` read resolved 8 levels of relations correctly.
8. Cascade verified: deleting a task removed its comments/history while leaving
   unrelated tasks intact.
9. Timestamps verified: `created_at` populated, `updated_at` auto-bumps on update.
10. All test rows deleted afterwards — **the database is empty of business data**
    (only `_prisma_migrations` holds a row).
11. `npm run dev` boots with `[database] MySQL connection established via Prisma`
    and `/api/health` returns `"database": "connected"`.

### Known issues / notes
- No seed data yet (no roles, departments, or admin user). Seeding the 2 roles,
  8 departments, 8 services and the first admin belongs to the auth phase.
- `Content` rows are a mirror of the Google Sheet; `sheet_row_id` must never be
  serialised to the frontend (enforced in the API layer in Phase 7, not by the DB).

### Next recommended phase
**Phase 3 — Auth & Users** (JWT, bcrypt, role middleware, seed admin, employee CRUD).
Not started — awaiting explicit go-ahead.

---

## Phase 3 — Authentication ✅ Complete

**Date:** 2026-09-15

Scope was authentication only: no employee CRUD, no client/project/task
features, no dashboards.

### Backend files created
- `src/services/auth.service.js` — login, token signing/verification, user resolution
- `src/controllers/auth.controller.js` — login, logout, me, admin-check
- `src/routes/auth.routes.js` — routes + a dedicated login rate limiter
- `src/middleware/auth.js` — `authenticate` (JWT) and `authorize(...roles)`
- `src/middleware/validate.js` — generic zod request validator
- `src/validators/auth.validator.js` — login schema
- `src/utils/ApiError.js`, `src/utils/asyncHandler.js`, `src/utils/response.js`
- `prisma/seed.js` — idempotent seed: 2 roles + first admin

### Backend files modified
- `src/config/env.js` — `bcryptSaltRounds`, plus `assertJwtSecret()` which refuses
  to boot in production on a missing/placeholder/short secret
- `src/middleware/errorHandler.js` — distinguishes deliberate `ApiError`s (safe
  message shown, logged as a warning) from unexpected faults (message hidden
  outside development)
- `src/routes/index.js` — mounts `/api/auth`
- `src/app.js` — calls `env.assertJwtSecret()` at startup
- `package.json` — `prisma.seed` hook + `prisma:seed` script
- `.env` / `.env.example` — real 96-char random `JWT_SECRET`, `BCRYPT_SALT_ROUNDS`,
  `SEED_ADMIN_*`

### Frontend files created
- `src/context/AuthContext.jsx` — session state, boot-time token restore, logout
- `src/hooks/useAuth.js`
- `src/routes/ProtectedRoute.jsx`, `src/routes/RoleRoute.jsx`
- `src/pages/Login.jsx` — RHF + zod form, show/hide password, server error display
- `src/pages/Unauthorized.jsx`, `src/pages/AdminOnly.jsx`
- `src/services/authApi.js`

### Frontend files modified
- `src/services/api.js` — bearer-token request interceptor, 401 response
  interceptor that clears the session, token storage helpers
- `src/main.jsx` — wraps the app in `<AuthProvider>`
- `src/App.jsx` — public `/login`, everything else behind `ProtectedRoute`,
  `/admin` additionally behind `RoleRoute`
- `src/layouts/AppLayout.jsx` — user identity strip + logout button
- `src/pages/Home.jsx` — greets the signed-in user

### API endpoints
| Method | Path | Auth |
|---|---|---|
| POST | `/api/auth/login` | public (rate-limited: 10 failed attempts / 15 min) |
| POST | `/api/auth/logout` | authenticated |
| GET | `/api/auth/me` | authenticated |
| GET | `/api/auth/admin-check` | authenticated + role `admin` |

### Security decisions
- Passwords hashed with bcrypt, cost 12. `passwordHash` is excluded from the
  Prisma `select` used for every response, so it cannot leak by accident.
- "Unknown user" and "wrong password" return the **same** 401 message, and an
  unknown identifier still runs a bcrypt comparison against a boot-generated
  dummy hash — so neither the message nor the response time reveals whether an
  account exists.
- Inactive accounts are rejected **after** the password is verified, so account
  status is not an oracle for attackers.
- `authenticate` re-reads the user from the database on every request rather
  than trusting the token's claims, so deactivating a user takes effect
  immediately instead of waiting for token expiry (test 9).
- Tokens carry `issuer: sage-crm` and expire per `JWT_EXPIRES_IN` (8h default).
- `JWT_SECRET` is only ever read server-side; it is never sent to the frontend
  and the app refuses to start in production if it is unset/placeholder/<32 chars.
- Frontend guards (`ProtectedRoute`, `RoleRoute`, `hasRole`) are navigation UX
  only — every check is independently enforced by `authenticate`/`authorize`.

### Testing performed — 19/19 passed
Run against the live API over HTTP with two temporary users (active employee,
inactive employee) created and removed by the test.

| # | Test | Result |
|---|---|---|
| 1 | Valid admin login | ✅ 200, role=admin, token issued; no password field in payload |
| 2 | Valid employee login | ✅ 200, role=employee; login by email also works |
| 3 | Invalid password | ✅ 401 "Invalid username/email or password" |
| 4 | Invalid user | ✅ 401, **identical message** to test 3 (no enumeration) |
| 5 | Logout | ✅ 200; logout without a token → 401 |
| 6 | Protected API without auth | ✅ no token → 401; malformed token → 401; token signed with wrong secret → 401 |
| 7 | Employee → admin endpoint | ✅ 403; admin through the same endpoint → 200 |
| 8 | Inactive user login | ✅ 403 `ACCOUNT_INACTIVE` |
| 9 | Deactivation vs. live token | ✅ existing token stops working immediately |
| 10 | Token expiry | ✅ expired token → 401 `TOKEN_EXPIRED` |
| 11 | Validation + storage | ✅ empty body → 400; password stored as bcrypt hash |

Also verified: `npm run build` (frontend) compiles clean, and the full
browser chain works through the Vite proxy — unauthenticated `/api/auth/me`
returns 401, login through `localhost:5173` returns a token.

### Known issues / notes
- **Logout is client-side by design.** JWTs are stateless, so the endpoint
  authenticates the caller and the frontend discards the token; a token already
  copied elsewhere stays valid until it expires. That is why `JWT_EXPIRES_IN` is
  short. A server-side denylist is the fix if this ever becomes a requirement.
- The token is stored in `localStorage` (readable by any script on the origin —
  the standard trade-off). Mitigated by the short lifetime and by the server
  re-checking role/status per request.
- `SEED_ADMIN_PASSWORD` in `.env` is `ChangeMe@123` — **change it after first
  login.** Re-running the seed never overwrites an existing admin's password.
  There is no change-password screen yet, so `legacy_backup/backend/scripts/set-password.js`
  (`npm run set-password -- <username>`) was added for it: it prompts for the
  password without echoing it, so it never reaches shell history or the process
  list, and writes only the bcrypt hash. Verified for the success path plus
  mismatch / too-short / unknown-user, each of which leaves the stored password
  untouched.
- No refresh-token flow yet; sessions simply expire after 8 hours.
- Departments/services are not seeded (Phase 4 scope). Only the `admin` and
  `employee` roles plus the admin user exist.

### Next recommended phase
**Phase 4 — Departments, Clients, Services** (CRUD + client 360 shell).
Not started — awaiting explicit go-ahead.

---

## Phase 4 — Team Management ✅ Complete

**Date:** 2026-09-16

Scope was employee and department management. No clients, projects, tasks,
dashboards, or attendance.

### Backend files created
- `src/services/department.service.js`, `src/controllers/department.controller.js`,
  `src/routes/department.routes.js`, `src/validators/department.validator.js`
- `src/services/user.service.js`, `src/controllers/user.controller.js`,
  `src/routes/user.routes.js`, `src/validators/user.validator.js`
- `tests/auth.test.js`, `tests/team.test.js` — the Phase 3 and Phase 4 suites,
  promoted out of scratch files so they can be re-run (`npm test`)
- `nodemon.json` — watches `src` only; without it, writing a test file into the
  project restarted the server mid-run

### Backend files modified
- `prisma/seed.js` — seeds the 8 service departments (idempotent upsert)
- `src/routes/index.js` — mounts `/api/departments` and `/api/users`
- `package.json` — `test`, `test:auth`, `test:team` scripts

### Frontend files created
- `src/pages/Employees.jsx` — table, search, 3 filters, sorting, pagination
- `src/pages/Departments.jsx` — table + create/edit modal
- `src/components/EmployeeForm.jsx` — create/edit form (all 11 fields)
- `src/components/Modal.jsx`, `ConfirmDialog.jsx`, `Pagination.jsx`, `StatusBadge.jsx`
- `src/services/usersApi.js`, `src/services/departmentsApi.js`
- `src/styles/ui.css` — shared admin UI primitives

### Frontend files modified
- `src/App.jsx` — `/employees` and `/departments` behind `RoleRoute allow={['admin']}`
- `src/layouts/AppLayout.jsx` — sidebar navigation (role-filtered), renders `<Outlet/>`
- `src/pages/Home.jsx` — links to the new admin screens
- `src/main.jsx` — imports `ui.css`
- Removed `src/pages/AdminOnly.jsx` — the Phase 3 probe page, now replaced by
  the real admin screens

### API endpoints
| Method | Path | Access |
|---|---|---|
| GET | `/api/departments` | any signed-in user (read-only) |
| GET | `/api/departments/:id` | any signed-in user |
| POST | `/api/departments` | admin |
| PUT | `/api/departments/:id` | admin |
| GET | `/api/users` | admin — `search`, `departmentId`, `roleId`, `status`, `page`, `limit`, `sortBy`, `sortDir` |
| GET | `/api/users/roles` | admin |
| GET | `/api/users/:id` | admin |
| POST | `/api/users` | admin |
| PUT | `/api/users/:id` | admin |
| PATCH | `/api/users/:id/status` | admin |

### Permission model
- The whole `/api/users` router is `authenticate + authorize('admin')` applied at
  the router level, so an employee cannot list, view, create, edit, or change the
  status of anyone — and a route added later cannot ship ungated by accident.
- Employees read their own record through `GET /api/auth/me` (Phase 3).
- Departments are readable by any signed-in user (employees need the list for
  their own filters later); writes are admin-only.

### Decisions worth recording
- **Self-lockout guards.** An admin cannot deactivate their own account or change
  their own role, and the last *active* admin cannot be deactivated or demoted —
  each would leave the system with nobody able to administer it.
- **Password on edit is optional.** Omitting the field keeps the existing
  password; it is never cleared by an edit. Sending one re-hashes it.
- **Employee codes** are auto-generated (`EMP001`, `EMP002`, …) from the highest
  existing code when the admin leaves the field blank.
- **`departmentId=none`** is a supported filter value for "not yet assigned" —
  a list an admin genuinely needs and one a numeric id cannot express.
- **Sort fields are whitelisted**; an unknown `sortBy` falls back to `name`
  rather than reaching Prisma as an arbitrary column name.
- **Profile image is a URL/path string, not an upload.** There is no file-upload
  infrastructure yet (multer is not installed). The validator accepts only
  `http(s)://…` or `/path`, which rejects `javascript:` and `data:` URIs that
  would otherwise be rendered straight into an `<img src>`.

### Testing performed — 58/58 passed (`npm run test:team`)
| Group | Covered |
|---|---|
| Departments | create, duplicate-name rejection, edit, list with counts, name validation, 404 |
| Create employee | all 11 fields persisted, auto employee code, no password in response, created user can log in |
| Create validation | duplicate username/email, invalid email, short password, username with spaces, non-existent role, non-existent department, `javascript:` image, missing name — all 400 |
| Edit | designation change, blank mobile → null, unassign/reassign department, password change takes effect, omitted password left intact |
| Activate/deactivate | deactivate blocks login (403), reactivate restores it, invalid status rejected |
| Self-lockout | cannot deactivate self, cannot change own role, last-active-admin rule, releases once a second admin exists |
| Search/filter/pagination | search by username/name/designation, filter by department / `none` / role / status, 7 results over 3 pages, `hasNext`/`hasPrev`, no page overlap, sort desc, unknown sort field safe, limit cap |
| Employee permissions | 8 admin endpoints all 403 for an employee, self-promotion to admin blocked and verified unchanged in the DB, departments readable, unauthenticated 401 |

Phase 3's suite still passes (19/19, `npm run test:auth`). Frontend
`npm run build` compiles clean, and the admin screens were verified through the
Vite proxy end to end.

### Known issues / notes
- No profile image **upload** — URL only (see above). Adding it means multer,
  a storage location, and static serving.
- Departments cannot be deleted, only created and edited. Deleting one that has
  employees or projects attached needs a reassignment flow, which is not in this
  phase's scope.
- No bulk actions and no CSV export.
- `GET /api/users` has no employee-facing variant yet. When a later phase needs a
  team directory for employees, that should be a separate, narrower endpoint
  rather than loosening this one.

### Next recommended phase
**Phase 5 — Clients & Services** (or per `architecture.md` §8, the clients/
services CRUD and the client 360 shell). Not started — awaiting explicit go-ahead.

---

## Phases 5–7 — Clients, Projects, Tasks ✅ Complete

**Date:** 2026-09-16

Delivered together, as requested. No schema change was needed — the Phase 2
model already covered all three modules, so **no new migration**.

### Backend files created
- Shared: `utils/scopes.js` (row-level visibility), `utils/pagination.js`,
  `utils/codes.js` (CL001 / PRJ001 / TSK0001), `utils/dates.js`, `utils/access.js`,
  `services/activity.service.js`, `validators/common.js`
- Clients: `services/client.service.js`, `controllers/client.controller.js`,
  `routes/client.routes.js`, `validators/client.validator.js`
- Projects: `services/project.service.js`, `controllers/project.controller.js`,
  `routes/project.routes.js`, `validators/project.validator.js`
- Tasks: `services/task.service.js`, `controllers/task.controller.js`,
  `routes/task.routes.js`, `validators/task.validator.js`
- `tests/work.test.js` — 145 checks (`npm run test:work`)

### Backend files modified
- `routes/index.js` — mounts `/api/clients`, `/api/projects`, `/api/tasks`
- user service/controller/routes — `GET /api/users/options` (active employees for dropdowns)
- `utils/ApiError.js` — `conflict()` (409)
- `app.js`, `routes/auth.routes.js`, `config/env.js` — rate limits read from
  `RATE_LIMIT_MAX` / `LOGIN_RATE_LIMIT_MAX` (defaults unchanged: 300 / 10); the
  global limiter now answers 429 in the standard JSON envelope
- `.env` — local dev limits raised (5000 / 100); `.env.example` documents both
- `package.json` — `test:work`; `npm test` runs all three suites

### Frontend files created
- Pages: `Clients.jsx`, `ClientDetail.jsx` (Client 360°), `Projects.jsx`,
  `ProjectDetail.jsx`, `Tasks.jsx`, `TaskDetail.jsx`
- Forms: `ClientForm.jsx`, `ProjectForm.jsx`, `TaskForm.jsx`
- Components: `Pill`, `Card`, `Stat`, `ProgressBar`, `SearchInput`, `SortHeader`
- `hooks/useListQuery.js` — debounced, race-safe filter/sort/pagination state
- `constants/labels.js`, `utils/format.js`
- `services/clientsApi.js`, `projectsApi.js`, `tasksApi.js`

### Frontend files modified
- `App.jsx` (six routes), `layouts/AppLayout.jsx` (Tasks / Projects / Clients nav),
  `services/usersApi.js` (`options`), `styles/ui.css`

### API endpoints
| Method | Path | Access |
|---|---|---|
| GET | `/api/clients` · `/options` · `/:id` · `/:id/overview` | signed-in, row-scoped |
| POST · PUT · PATCH `/:id/status` · DELETE | `/api/clients` | admin |
| GET | `/api/projects` · `/options` · `/:id` · `/:id/detail` | signed-in, row-scoped |
| POST · PUT · PUT `/:id/members` · DELETE | `/api/projects` | admin |
| GET | `/api/tasks` · `/:id` · `/:id/comments` · `/:id/history` | signed-in, row-scoped |
| POST | `/api/tasks/:id/comments` | anyone who can see the task |
| PUT `/:id` · PATCH `/:id/status` | `/api/tasks` | admin; or the **assignee** (notes / permitted statuses only) |
| POST · PATCH `/:id/priority` · PATCH `/:id/assign` · DELETE | `/api/tasks` | admin |

### Permission model (enforced in the API, defined once in `utils/scopes.js`)
| | Admin | Employee |
|---|---|---|
| **Tasks — see** | all | assigned to them, created by them, or in a project they belong to |
| **Tasks — status** | any | own assigned task only: To Do / In Progress / Waiting / Pending Approval / Completed. Not Revision Required or Cancelled, and cannot reopen a cancelled task |
| **Tasks — edit** | all fields | `notes` on own assigned task only; any other field is a 403 and nothing is saved |
| **Tasks — comment** | yes | on any task they can see |
| **Tasks — create / assign / priority / delete** | yes | no (403) |
| **Projects — see** | all | member, or holds a task in it (then sees only their own tasks inside it) |
| **Clients — see** | all | clients their projects/tasks connect them to |
| **Projects / clients — write** | yes | no (403) |
| **Activity log on detail pages** | shown | hidden |

Records outside an employee's scope return **404, not 403**, so ids cannot be probed.

### Decisions worth recording
- **Delete is guarded, not cascaded.** A client with projects/tasks, or a project
  with tasks, returns 409 with a message pointing to Inactive / Cancelled.
  Deleting a task removes its comments and history; its subtasks are detached
  (MySQL cannot cascade a self-reference) rather than blocking the delete.
- **A task's client follows its project.** Choosing a project sets the client; a
  conflicting explicit client is a 400. Moving a project to another client moves
  its tasks in the same transaction. Removing a task from its project keeps the client.
- **Task history** is written in the same transaction as the change, one row per
  field that actually changed, with readable names (not ids) so it stays
  meaningful after renames. No-op changes write nothing.
- **Progress** = completed / (all − cancelled), always counted across the whole
  project, so an employee who sees only their own tasks still sees the real figure.
- **Activity logs** are written for every client/project/task mutation now, so
  the detail pages have real data; the full activity-log module is a later phase.
- **Assignment** requires an active employee. Reassigning (taking work from
  someone) is confirmed in the UI; a first assignment is not.
- **Content** has no `project_id` in the schema, so a project's content is the set
  linked through its tasks (`tasks.content_id`). Communications and content
  sections run real queries and show empty states until those phases write data.
- **Dates** are formatted from the ISO string, not a local `Date`, so a due date
  never shifts by a day in timezones west of UTC.

### Testing performed — 222/222 passed (`npm test`)
- `test:auth` 19/19 and `test:team` 58/58 — earlier suites still green.
- `test:work` 145/145:
  - **Clients:** create/view/edit, auto code, email normalisation, 6 validation
    cases, duplicate code, all 4 statuses, search + status filter + pagination.
  - **Projects:** create with every field + team, 7 validation cases (end before
    start, inactive/unknown member, ...), edit, all 7 statuses, `completedAt`
    set/cleared, add/remove members.
  - **Tasks:** create with deadline date + time, client derived from project, 7
    validation cases, all 7 statuses, priority, reassign twice, deadline + notes,
    comments, blank comment rejected, history contents and readable names, no-op
    writes no history, filters (project, overdue, priority, unassigned, search,
    due range), pagination.
  - **Employee permissions:** scoped client list and 404 out of scope; 4 client
    writes 403; member vs non-member project access; 4 project writes 403; task
    visibility; `mine` filter; own-task status (4 allowed, 2 refused); notes
    allowed; title/dueDate/assignee/priority edits refused with the task verified
    untouched; comment + history; non-assignee status/notes 403; out-of-scope 404;
    create/assign/priority/delete 403; cannot reopen a cancelled task; activity hidden.
  - **Detail payloads:** project detail (client, team, tasks, content, deadlines,
    progress 33%, communications, activity); Client 360° for admin and scoped for
    an employee; moving a project moves its tasks.
  - **Delete rules:** client 409, project 409, parent task detaches its subtask,
    task delete cascades comments/history, empty project and client deletable.
- Frontend `npm run build` compiles clean.

### Known issues / notes
- **The new screens were verified by build and by the API suite, not by clicking
  through them in a browser.** A manual pass is still worth doing.
- The service catalogue (`services`, `client_services`) has no UI yet — it was not
  in the Phase 5 brief, so the Client 360° has no Services section.
- `GET /api/users/options` is admin-only, so the task list's assignee filter is
  admin-only too.
- The project list's progress bar counts cancelled tasks in the denominator; the
  project detail page excludes them and is the accurate figure.
- Activity logs are recorded but not yet browsable on their own (Phase 11).
- `.env` rate limits are raised for local development. **Do not copy those
  values to production.**

### Next recommended phase
**Phase 8** — not started, awaiting explicit go-ahead.

---

## Employee Dashboard ✅ Complete

**Date:** 2026-09-16

Answers "What work do I need to complete today?" on the home page (`/`).

### Files
- Backend created: `src/services/dashboard.service.js`, `src/routes/dashboard.routes.js`,
  `tests/dashboard.test.js` (`npm run test:dashboard`)
- Backend modified: `src/routes/index.js` (mounts `/api/dashboard`), `package.json`
- Frontend created: `src/services/dashboardApi.js`
- Frontend modified: `src/pages/Home.jsx` (replaced the Phase 1 placeholder), `src/styles/ui.css`

### Endpoint
`GET /api/dashboard/me?today=YYYY-MM-DD` — any signed-in user. There is no user
id parameter; the only dashboard that can be requested is the caller's own.

### What counts as what
| Section | Rule |
|---|---|
| Scope | tasks **assigned to** the caller (not ones they created, not the rest of their project team's) |
| Open | status not Completed / Cancelled |
| Pending | open and To Do, Waiting, Pending Approval or Revision Required |
| In progress | In Progress |
| Due today | open, due date = today |
| Overdue | open, due date before today |
| Upcoming | open, due in the next 7 days (after today) |
| High priority | open, High or Urgent |
| Recently completed | completed in the last 7 days, newest first |
| Total | all open tasks |

Every task list is sorted **priority (Urgent → Low) → due date (undated last) →
due time (untimed last)**. Sections show up to 20 tasks with the full count.

### Decisions
- **"Today" is the browser's date**, sent as `today`. The server's UTC day lags
  IST until 05:30, so without it a morning login would show yesterday's view. The
  value is accepted only within a day of the server date, so it corrects for
  timezone but cannot be used to browse arbitrary dates.
- Sorting is done in the service, not SQL, because MySQL cannot put nulls last on
  both date and time in one ORDER BY; one person's open work is small.
- The Overdue section is hidden when empty, so the page leads with what needs
  action. A one-line headline summarises the day above the counts.
- The dashboard refreshes when the browser tab regains focus.
- Admins see the same page for their own assigned work; an org-wide admin
  dashboard is a separate piece of work.

### Testing performed — 28/28 passed (full suite 250/250)
Three employees plus the admin, sharing one project with different assignments:
- **Anu** (11 tasks covering every case): exact summary counts; each section's
  contents and **order** (urgent 09:00 before urgent 10:00 before high with no time;
  medium-overdue before older low-overdue; undated after dated); +10-day task
  outside Upcoming; 20-day-old completion outside Recently completed; cancelled
  task never shown.
- **Isolation:** Anu does not see Bala's tasks, a task she created for Bala, or an
  unassigned task in her own project; Bala sees none of Anu's; Chitra (no
  assignments) gets all zeros; the admin's personal dashboard shows no employee work.
- **Live changes:** completing a task through the task API moves it out of due
  today/pending into recently completed; reassigning a task moves it between
  dashboards in the right sort position.
- **`today` parameter:** tomorrow's date turns today's tasks overdue; a far date
  and a malformed date are 400; omitting it uses the server date.
- **Access:** unauthenticated 401; no route exists for another user's dashboard.

### Known issues / notes
- Verified by the API suite and a clean build, not yet clicked through in a browser.
- Summary cards are not clickable links into pre-filtered task lists yet (the task
  list does not read status/overdue filters from the URL).

---

## Attendance Tracking ✅ Complete

**Date:** 2026-09-16

No schema change — the Phase 2 `attendance` table already had login, logout,
duration, work date and session status (`open` / `closed` / `auto_closed`).

### Files
- Backend created: `src/services/attendance.service.js`, `src/routes/attendance.routes.js`,
  `tests/attendance.test.js` (`npm run test:attendance`)
- Backend modified: `services/auth.service.js` (opens a session on login, `sid` in the
  JWT, rejects tokens whose session ended), `middleware/auth.js` (`req.sessionId`),
  `controllers/auth.controller.js` (logout closes the session), `app.js` (stale-session
  sweeper), `config/env.js` + `.env.example` (`BUSINESS_TIMEZONE`, `WEEKLY_OFF_DAYS`),
  `routes/index.js`, `package.json`, `tests/auth.test.js` (see below)
- Frontend created: `pages/Attendance.jsx` (admin: Daily / Monthly / Login-logout
  history tabs), `pages/EmployeeAttendance.jsx` (admin: one employee's history),
  `pages/MyAttendance.jsx` (employee summary), `components/AttendanceMonth.jsx`,
  `components/CorrectSessionDialog.jsx`, `services/attendanceApi.js`
- Frontend modified: `App.jsx`, `layouts/AppLayout.jsx` (nav), `constants/labels.js`,
  `utils/format.js`, `styles/ui.css`

### How it is recorded (automatically)
| Event | Effect |
|---|---|
| Successful login | Opens a session dated in the business timezone; its id goes in the JWT as `sid`. Failed logins record nothing. |
| Any authenticated request | Refreshes the session's last-activity time (at most once per 5 min). |
| Logout | Closes **that** session: logout time + working duration. The token is rejected from then on (`401 SESSION_ENDED`). |
| Token lifetime passes with the session still open | Auto-closed (`auto_closed`) with logout = **last recorded activity**, and a note explaining why. |

### Missed logouts — handled safely
- A session cannot outlive the token that opened it, so an open session older than
  the token lifetime is certainly abandoned. Closing it at the last activity (not at
  token expiry) means a forgotten logout never credits hours nobody worked.
- The sweep runs on the user's next login, before every admin attendance read, and
  every 15 minutes. A concurrent real logout cannot be overwritten (the update is
  conditional on the session still being open).
- Recent open sessions whose token is still valid are left alone.
- Days with an auto-closed session are flagged **Missed logout** and highlighted.
- Admins can correct the logout time. Validation: after login, not in the future,
  at most 24h. The correction appends who changed it and the previous values to the
  session notes.

### Multiple sessions
Logging in on two devices opens two sessions; logging out of one leaves the other
working. Daily worked time is the **union** of the session intervals, so overlap is
counted once (09:00–11:00 + 10:00–12:00 = 3h, not 4h).

### Daily attendance status
Present · Logged in (open session) · Missed logout · Absent (past working day, no
login) · Not logged in (today, no login yet) · Weekly off · Not joined (before the
joining date). Absent is only counted from the joining date (or account creation) to
today, excluding `WEEKLY_OFF_DAYS` (default Sunday).

### API (all require login)
| Method | Path | Access |
|---|---|---|
| GET | `/api/attendance/me/today` | own |
| GET | `/api/attendance/me?month=YYYY-MM` | own |
| GET | `/api/attendance/daily?date=&departmentId=` | admin |
| GET | `/api/attendance/monthly?month=&departmentId=` | admin |
| GET | `/api/attendance/users/:userId?month=` | admin |
| GET | `/api/attendance/sessions?userId=&status=&from=&to=&page=` | admin |
| PATCH | `/api/attendance/sessions/:id` `{ logoutAt, notes }` | admin |

### Change to earlier behaviour
Logout used to be client-side only (Phase 3 known issue). It now ends the token
server-side. `tests/auth.test.js` previously reused a logged-out token for a later
check; it now asserts that token is rejected and logs in again (19 → 21 checks).
Tokens issued before this change carry no `sid` and keep working until they expire.

### Testing performed — 57/57 passed (full suite 309/309)
- **Normal login/logout:** session opened and dated today; "today" shows active;
  logout closes it with the right duration (2h); logout response reports it; the
  token is dead afterwards; a failed login records nothing.
- **Multiple sessions:** two logins → two open sessions; logging out one leaves the
  other device working; overlapping history counts 240 min, not 300; first login /
  last logout correct.
- **Missed logout:** abandoned session auto-closed on next login with logout = last
  activity (180 min, not token expiry); reason noted; a recent valid open session is
  not touched; the sweep also runs from admin reads; the day shows Missed logout;
  admin correction to 480 min with audit note; before-login / future / over-24h /
  missing corrections rejected.
- **Different employees:** daily view shows each person's correct status; an employee
  sees only their own sessions; 4 admin endpoints and session correction → 403 for an
  employee; unauthenticated → 401.
- **Monthly filtering:** June and July totals separated correctly per employee;
  average per day; June's 4 Sundays off and 24 absent days; the employee history lists
  all 30 days with correct per-day status; an employee who joined 20 June has 9 absent
  days, not 24; session history filtered by employee + date range and by status;
  invalid months → 400.
- Frontend `npm run build` compiles clean.

### Known issues / notes
- Verified by the API suite and a clean build; the screens have not been clicked
  through in a browser yet.
- A session that crosses midnight counts towards the day it started.
- Holidays are not modelled — a public holiday with no logins shows as Absent.
- Closing the browser without logging out is recorded as a missed logout once the
  token expires (8h). That is intentional: the time stops at the last activity.

---

## Phase 10 — Content Calendar Integration ✅ Complete (pending Google deployment)
## Phase 11 — SMM Workflow ✅ Complete

**Date:** 2026-09-16

```
React  →  Node.js API  →  Google Apps Script  →  Google Sheets
                 ↘ MySQL (workflow, history, revisions, production task)
```

> **Not yet connected to a real Google Sheet.** The Apps Script has to be deployed
> from the team's Google account (steps in
> `google-apps-script/content-calendar/README.md`). All tests run the real `.gs`
> code inside an emulator. Until deployed, `/api/content` returns 503
> `CONTENT_CALENDAR_NOT_CONFIGURED` and the page says so.

### Files
**Google Apps Script** (`google-apps-script/content-calendar/`): `Code.gs`,
`SheetService.gs`, `Utils.gs`, `appsscript.json`, `README.md` (deploy guide + contract).

**Backend created:** `src/integrations/googleSheets/contentSheetClient.js`,
`src/services/content.service.js`, `src/routes/content.routes.js`,
`prisma/migrations/20260916101836_content_workflow/`, `tests/content.test.js`,
`tests/support/appsScriptEmulator.js`, `tests/support/backendProcess.js`.

**Backend modified:** `prisma/schema.prisma`, `src/routes/index.js`, `src/config/env.js`,
`src/utils/ApiError.js` (`serviceUnavailable`), `.env.example`, `package.json`.

**Frontend created:** `pages/ContentCalendar.jsx`, `components/content/ContentViews.jsx`
(calendar grid, list, stepper, detail view), `components/content/ContentForm.jsx`,
`components/content/ContentDetailModal.jsx` (workflow actions), `services/contentApi.js`,
`tests/hiddenId.test.mjs` (`npm test` in `frontend/`).

**Frontend modified:** `App.jsx`, `layouts/AppLayout.jsx`, `constants/labels.js`,
`styles/ui.css`, `package.json`. Root `.gitignore` (test build output).

### Migration `content_workflow`
Checked `content` and `revisions` were empty (0 rows) immediately before applying.
- `content.status` enum → workflow stages: planning, plan_review,
  plan_changes_requested, plan_approved, in_production, smm_review, final_review,
  revision_requested, approved, published, cancelled.
- `content.approval_status` → not_sent, pending, approved, changes_requested.
- `content.post_link` added. `revisions.kind` (plan / final) added.

### Phase 10 — how the integration works
- **Apps Script** is a POST-only JSON web app. Every request carries the shared
  secret **in the body** — Apps Script cannot read request headers (the original
  plan said "header"), and a query-string secret would be logged. The secret is a
  script property, compared in constant time; unset = everything rejected.
- **IDs**: column A `ID`, generated by the script under `LockService`; the highest
  issued ID is kept in a script property, so a deleted ID is never reused. Callers
  cannot set or change it. The script creates the tab + headers on an empty sheet and
  refuses a tab whose first header is not `ID`.
- **Sheets quirks handled**: typed dates come back as the same calendar day (not
  shifted by timezone); values starting with `= + - @` are stored as text, preventing
  formula injection, and read back unchanged.
- **Node client** is the only code that reads the URL/secret. It follows Google's 302
  redirect, times out (15s default), and maps every failure to a generic error:
  unreachable/HTTP error/HTML page/bad JSON → 502, timeout → 504, lock busy → 503,
  secret mismatch → 502 "not configured correctly", not configured → 503. Neither the
  URL nor the secret appears in any response or log line.
- **Sheet ↔ MySQL**: the sheet is the source of truth for planning text (date,
  platform, type, topic, caption, notes, post link) — edits made directly in the sheet
  are picked up on the next read and recorded in history as "edited in Google Sheets".
  MySQL is the source of truth for the workflow (stage, approval, feedback, revisions,
  designer, deadlines) and also writes it into the sheet for readability. Rows added
  directly in the sheet are imported at Planning. A row deleted by hand is not listed,
  and its workflow history is not silently destroyed.
- **Write order**: sheet first, then one DB transaction; a failed sheet write changes
  nothing, and a failed DB write reverts the sheet (create removes the row).
- **Hidden ID**: the API's `id` is the sheet ID. The frontend uses it only for API
  calls: never rendered, not in any URL (there is no `/content/:id` route — the
  selected item lives in component state).

### Phase 11 — workflow
| Step | Action | From → To | Who |
|---|---|---|---|
| Content planning → client review | `submit_plan` | Planning / Changes Requested → Client Review (Plan) | SMM |
| Client feedback on plan | `record_plan_feedback` | → Plan Approved, or → Changes Requested (+ plan revision) | SMM |
| Production | `assign_production` | Plan Approved → In Production (+ production task); reassign later | SMM |
| Production done | `submit_production` | In Production / Revision Requested → SMM Review | SMM or assigned designer |
| SMM review | `smm_review` | → Client Review (Final), or back to In Production (internal, no client revision) | SMM |
| Client feedback on final | `record_final_feedback` | → Approved, or → Revision Requested (+ final revision) | SMM |
| Published | `publish` | Approved → Published (date + post link) | SMM |
| Cancel | `cancel` | any open stage → Cancelled | SMM |

"SMM" = admins + `CONTENT_MANAGER_DEPARTMENTS` (default `SMM`). Clients never log in:
feedback steps record what the client said, with who recorded it.

- **Approval status** tracks the client's latest decision (Not sent / Awaiting client /
  Approved / Changes requested).
- **Revisions**: each client change request opens a numbered revision (plan or final,
  assigned to the SMM owner or designer) that closes when the work is resubmitted.
  Revision count is kept on the item and in the sheet.
- **Production assignment** creates a real task in the task module, assigned to the
  designer, due on the design deadline (default: final deadline − 2 days, per
  architecture). The task follows the workflow: Pending Approval on submit, In
  Progress on SMM rework, Revision Required on client revision, Completed on client
  approval, Cancelled on cancel/delete.
- **Content history** records every stage change, approval change, feedback entry,
  SMM review note, designer/deadline change, publication and field edit, with who
  made it. Every step is also in the activity log.
- **Visibility**: SMM see all content; the designer sees items assigned to them and
  may only submit production; other employees see nothing (404).
- Published content cannot be edited, deleted, or moved.

### Testing performed
**Backend `npm run test:content` — 124/124** (own backend on :5057 wired to the
emulator running the real `.gs` files; a second backend on :5059 with no Apps Script):
- **Empty sheet**: empty list; tab + `ID` header created; a sheet with the wrong first
  column refused.
- **Create**: 201 with ID 1; sheet row and DB mirror written; date round-trips without
  timezone shift; 4 invalid creates rejected and never reach the sheet.
- **Auto-ID**: 1, 2, 3; deleted 3 not reused (next is 4); 5 concurrent creates → 5–9;
  high-water mark stored; caller-supplied id ignored.
- **Read**: list, detail with history, month + search filter.
- **Update**: sheet + response + history updated; an id-only update rejected; the
  script refuses to change the ID; formula injection neutralised and read back intact;
  manual sheet edits synced with history; a row added in the sheet is imported.
- **Delete**: row + mirror removed, then 404; deleting a row already removed by hand
  still cleans up.
- **Invalid ID**: `abc`, `0`, `-1`, `1.5`, `01`, 11 digits → 400; unknown ID → 404
  on GET/PUT/DELETE; the script also rejects a malformed ID itself.
- **Hidden ID / credentials**: no response contains the secret or URL; wrong or missing
  secret rejected by the script; no data over GET.
- **Google Sheet failure**: HTTP 500, HTML page, bad JSON, spreadsheet error, timeout →
  502/502/502/502/504 with nothing leaked; lock busy → reads still work, writes 503;
  no DB rows from failed creates; recovers immediately; secret mismatch → 502; not
  configured → 503.
- **Workflow (full path)**: create by SMM → plan review → changes requested (revision
  #1) → edit + resubmit (revision #1 closed) → plan approved → designer cannot act
  before assignment → inactive designer refused → production assigned (task created,
  due final − 2, sheet updated) → designer sees it and may only submit → designer cannot
  approve own work → SMM rework (no client revision) → SMM approve → client revision
  (#2, task Revision Required) → resubmit (#2 closed) → approve → task completed → bad
  link refused → published (sheet shows Published, link, 2 revisions) → no further
  edits/deletes/actions.
- **History**: 14 stage changes in exact order, 4 client feedback entries, who changed
  each, production-task history mirrors the workflow, activity log entries.
- **Permissions**: non-SMM cannot create or see (403/404); options endpoint 403;
  invalid transitions 409; unknown action 404; feedback required for changes.
- **Cancel / delete mid-production**: production task cancelled (and unlinked on delete).
- **Sheet outage mid-workflow**: the step fails and stage + history are untouched.

**Frontend `npm test` — 10/10**: the real calendar grid, list, detail view and edit
form rendered with a sentinel ID — the ID appears nowhere in the markup; a negative
control proves a leak would be caught; no `/content/:id` route exists.

**Full backend suite 433/433**; frontend build clean.

### Known issues / notes
- **Deploy the Apps Script** before the page works (README). Never reset the
  `CONTENT_LAST_ID` script property or recreate the sheet from scratch: new IDs would
  collide with existing workflow records.
- Screens verified by the render test, API suite and build — not yet clicked through
  in a browser, and never against a live Google Sheet.
- The emulator reproduces Apps Script behaviour but not Google quotas (e.g. ~20k
  URL-fetch calls/day, 6-minute execution limit, 30 concurrent executions). Fine at
  agency scale; revisit if the calendar grows into many thousands of rows, since
  `list` reads the whole sheet.
- If the DB transaction fails and the sheet revert also fails, the two can disagree
  on workflow columns until the next workflow step rewrites them; the error is logged.
- Notifications for workflow events (e.g. "revision requested") are not sent yet.

---

## Phase 12 — Production Automation ✅ Complete

**Date:** 2026-09-16

Formalises the production task that Phase 11 already created, with documented
date rules, a parent/child task structure, and production-staff validation.
**Special date rules: [`docs/production-deadlines.md`](production-deadlines.md).**

### Files
- Backend created: `src/utils/productionDeadline.js` (the rules, pure function),
  `src/services/production.service.js` (parent/child tasks, recalculation, status
  sync), `tests/productionDeadline.test.js`, `tests/production.test.js`
- Backend modified: `services/content.service.js` (uses the above; old inline
  production-task code removed), `routes/content.routes.js` (strict dates, no
  `designDeadline` input, preview endpoint), `config/env.js` +
  `.env.example` (`PRODUCTION_DEPARTMENTS`), `tests/content.test.js`,
  `tests/support/backendProcess.js`, `package.json`
- Frontend created: `components/content/ProductionDeadlinePreview.jsx`
- Frontend modified: `ContentForm.jsx` (design-deadline input removed, live
  preview), `ContentDetailModal.jsx` (production staff only, preview),
  `ContentViews.jsx` (both deadlines, links to parent and production tasks),
  `tests/hiddenId.test.mjs`, `services/contentApi.js`
- Docs: `docs/production-deadlines.md` (new)

### Behaviour
- Production deadline = **final deadline − 2 calendar days**, then: missing →
  refused; invalid calendar date → refused (no rollover); final deadline passed →
  refused; weekly off day → moved **earlier**; ends up before today → today,
  *compressed*. Priority from days left (≤1 urgent, 2–3 high, else medium).
- The production (design) deadline can no longer be typed in anywhere — it is
  always derived, and recalculated when the final deadline changes.
- Assignment creates a **parent** task (SMM owner, due on the final deadline) and a
  **child** production task (`parent_task_id` → parent) with client, content
  (topic + link), content type, department, assignee, production deadline and
  priority. Reassignment updates the same child. The child tracks the workflow; the
  parent completes on publish; cancel/delete cancels both.
- Only employees in `PRODUCTION_DEPARTMENTS` (default Graphic Design, Video / Reel
  Editing) can be assigned.
- `GET /api/content/production-deadline?finalDeadline=` (content managers)
  returns the calculation, used by the UI previews.
- **Date validation is now strict for all content dates**: `2026-02-30` used to
  pass because `Date.parse` rolls it over to 2 March.

### Testing performed — full backend suite 557/557, frontend 10/10
**`test:deadline` — 65/65 (pure rules, no server):**
normal (spec example 10 Sep → 8 Sep; relative-to-today case); missing (null,
undefined, ''); invalid (10 malformed/impossible dates, leap-year check, invalid
"today"); past (yesterday, last year rejected; today / tomorrow / +2 days →
today, urgent); weekend (Sunday → Saturday; Sat+Sun off → Friday; Saturday kept;
Sunday final → Friday; Fri–Sun off → Thursday; moving back past today → today;
all-days-off config error); month boundary (1 Oct → 29 Sep; 2 Mar 2026 → 28 Feb;
2 Mar 2028 → 29 Feb; 1 Mar 2026 → 27 Feb; 2 Jun → 31 May Sunday → 30 May); year
boundary (1 Jan 2027 → 30 Dec 2026; 2 Jan → 31 Dec; 2 Jan 2029 → 31 Dec Sunday →
30 Dec; compressed across New Year); priority tiers; purity. Every calendar fixture
is asserted before it is used.

**`test:production` — 59/59 (real workflow, emulator, no hardcoded dates):**
- **Normal:** both tasks created; every required field checked on the child (client,
  content, content type, department, assignee, production deadline, priority,
  parent task, related content); parent's owner/department/due/status; task API
  shows parent ↔ subtask.
- **Video/reel editor + reassignment:** same child task, assignee and department
  switched, history recorded. Web Development employee → `NOT_PRODUCTION_STAFF`,
  nothing created.
- **Missing date:** assignment refused, no tasks, stage unchanged, Google Sheet
  untouched; preview reports the same code.
- **Invalid date:** 5 invalid values rejected on create and preview; 29 Feb in a
  non-leap year rejected on update.
- **Past date:** yesterday refused; today → due today, urgent, explained in history.
- **Weekend:** a final deadline whose −2 day is a Sunday → due the Saturday before,
  explained in history.
- **Month boundary:** 1st of the month after next → due in the previous month;
  preview agrees.
- **Year boundary:** 1 January next year → due in December this year; 2 January
  preview.
- **Deadline changes:** moving the final deadline recomputes the child and moves the
  parent, with history; moving it into the past or clearing it during production is
  refused with the tasks and the sheet unchanged.
- **Completion:** client approval completes the child; publishing completes the
  parent. Preview endpoint 403 for non-managers.

The Phase 10/11 suite was updated for the new structure (production task is now a
child; no design-deadline input; dates computed relative to the business-timezone
"today"): still 124/124.

### Known issues / notes
- Public holidays are not considered — only weekly off days.
- One production assignee per content item. A post that needs both a designer and a
  video editor would need a second content item (or a manually created subtask).
- Parent tasks are created at the first production assignment, not when content is
  planned.
- Test note: ports **5060/5061** are on the Fetch spec's blocked-port list — Node's
  `fetch` refuses them — so test backends avoid them.
- Screens verified by build, render test and API suites; not clicked through in a
  browser, and the calendar is still not connected to a live Google Sheet.

---

## Phase 13 — Notifications ✅ Complete

**Date:** 2026-09-16

### Migration `notifications_dedupe` (additive; `notifications` had 0 rows)
- `NotificationType` gains `task_assigned` ("task assignment" is neither a new task nor a reassignment).
- `notifications.dedupe_key` (unique, nullable) — lets the reminder sweep run repeatedly without duplicates.
- Index `(user_id, created_at)` for the inbox query.
Generated with `prisma migrate diff` (`migrate dev` refuses to run non-interactively when adding a unique constraint) and applied with `migrate deploy`.

### Files
- Backend created: `services/notification.service.js`, `routes/notification.routes.js`, `tests/notifications.test.js`
- Backend modified: `services/task.service.js` (new task + every change via `applyChange`), `services/production.service.js` (production task / reassignment), `services/content.service.js` (workflow approvals and revisions), `app.js` (reminder sweeper), `routes/index.js`, `prisma/schema.prisma`
- Frontend created: `components/NotificationBell.jsx`, `pages/Notifications.jsx`, `services/notificationsApi.js`
- Frontend modified: `layouts/AppLayout.jsx` (bell), `App.jsx`, `constants/labels.js`, `styles/ui.css`

### Triggers
| Type | When | Recipient |
|---|---|---|
| New task | task created with an assignee | assignee |
| Task assigned | an unassigned task gets an assignee | assignee |
| Reassignment | assignee changes / removed; production task reassigned | new assignee + previous assignee |
| Production task | production assigned (Phase 12) | designer / editor |
| Deadline approaching | open task due today or tomorrow (sweep) | assignee |
| Overdue | open task past its due date (sweep) | assignee |
| Approval update | task submitted for approval; client approves plan/final; production submitted; SMM approves; published | task creator / SMM owner / designer |
| Revision request | task set to Revision Required; client or SMM requests changes | assignee / SMM owner / designer |
| Task completed | task marked completed | task creator |

### Rules
- **Only authorised recipients**: notifications go only to people who can already open the related record (task assignee/creator; content SMM owner/designer).
- **Never the actor**: nobody is notified about something they did themselves.
- **Active users only.**
- **Atomic**: event notifications are written in the same transaction as the change — a rejected change creates none.
- **Reminders** come from a sweep that runs at startup, every 30 minutes, and whenever a user opens their notifications. Each reminder has a dedupe key including the due date, so repeated sweeps never duplicate it but moving a deadline produces a fresh one. Completed/cancelled tasks and inactive assignees get none.
- **Links**: task notifications link to `/tasks/:id`; content notifications link to `/content` only — no content sheet id or internal id is exposed.

### API (own notifications only; no user id parameter anywhere)
`GET /api/notifications?status=all|unread|read&type=&page=&limit=` · `GET /api/notifications/unread-count` · `PATCH /api/notifications/:id/read` · `PATCH /api/notifications/:id/unread` · `PATCH /api/notifications/read-all`. Another user's notification → 404.

### UI
Bell in the sidebar with an unread badge (polls every minute and on tab focus), dropdown of recent notifications (click opens the linked page and marks it read, "Mark all read"), and a Notifications page (All / Unread / Read, type filter, pagination, per-item read/unread toggle, mark all read). Bell and page stay in sync.

### Testing — `npm run test:notifications` 57/57 (own backend :5067 + Apps Script emulator)
- **New task**: assignee notified with link; others and the creator not; self-assignment silent.
- **Assignment / reassignment**: task_assigned on first assignment; both parties on reassignment (names given); unassign notifies the removed person.
- **Task approval / revision / completion**: creator on submit-for-approval and completion; assignee on revision required; completer not notified.
- **Reminders**: due today (with time) and tomorrow notified, +3 days not; overdue notified; completed/cancelled overdue not; three repeated sweeps create no duplicates; moving a deadline creates a fresh reminder.
- **Content workflow**: plan changes → owner revision request; plan approved → owner approval update; production task to designer (linked to the task); reassignment to editor → editor production task + designer reassignment; submit → owner; SMM changes → editor revision request; SMM approve, client revision, client approval, publish → editor; the SMM owner never notified about their own steps; no internal ids in payloads.
- **Read/unread**: unread count matches; mark read sets readAt and decrements; idempotent; status filters; mark unread restores; pagination; type filter; newest first; mark all read → 0 and doesn't touch other users.
- **Authorisation**: marking someone else's notification read/unread → 404 and unchanged; lists never overlap; admins see only their own; `userId` query ignored; 401 unauthenticated; malformed id 400.
- **Atomicity**: a rejected change creates no notification.

---

## Phase 14 — Communication History ✅ Complete

**Date:** 2026-09-16

No migration — the Phase 2 `communications` table already had every field.

### Files
- Backend created: `services/communication.service.js`, `routes/communication.routes.js`, `tests/communications.test.js`
- Backend modified: `services/content.service.js` (content detail includes its communications; `canSee` exported), `routes/index.js`, `package.json`
- Frontend created: `pages/Communications.jsx`, `components/communications/CommunicationForm.jsx`, `components/communications/CommunicationViews.jsx` (table, detail, timeline), `services/communicationsApi.js`
- Frontend modified: `pages/ClientDetail.jsx`, `pages/ProjectDetail.jsx` (Log + View all), `components/content/ContentViews.jsx` + `ContentDetailModal.jsx` (communications section + Log), `layouts/AppLayout.jsx`, `App.jsx`, `constants/labels.js`, `styles/ui.css`, `tests/hiddenId.test.mjs`

### Fields
Client (required), Project, Content, Date (required), Time, Type (WhatsApp / Phone call / Email / Meeting / Other), Message, Added by (automatic), Follow-up date, Notes. A message or notes is required; follow-up cannot be before the date; dates are strict calendar dates.

### Links
- The project must belong to the client; the content must belong to the client — otherwise 400. Changing the client re-validates the project and content together.
- Content is referenced by its Content Calendar id (the id the calendar API uses) and resolved server-side; the internal content row id is never exposed. In the form, content options are keyed by list position, so the sheet id is not even in an `<option value>`. If the calendar is unavailable, the communication can still be logged (an existing content link is kept on edit).
- Shown on the Client 360°, the project detail page and the content detail, each with "Log communication".

### Permissions
| | Admin | Employee |
|---|---|---|
| View | all | clients their work connects them to (same scope as Clients), including records others logged |
| Create | any client | clients in scope; only projects they can see; only content they can see |
| Edit | any | only records they logged |
| Out of scope | — | 404 (no id probing) |

### API
`GET /api/communications` (search, type, clientId, projectId, contentId, addedById, from, to, followUp=due\|upcoming\|any, sortDir, page, limit) · `POST /api/communications` · `GET /api/communications/:id` · `PUT /api/communications/:id`. Newest first by date then time. Delete was not requested and is not provided.

### Testing — `npm run test:communications` 65/65 (own backend :5069)
- **Create**: all fields, links to client/project/content, exact date/time/follow-up, author, all 5 types, optional project/content.
- **Validation**: 11 invalid payloads (missing client/type/date, unknown type, impossible date, bad time, no message or notes, follow-up before date, project/content of another client, unknown content) + unknown client 404.
- **View / edit**: edit type, clear time and follow-up; author and links preserved; client change with stale project refused; moving client + project + content together works; empty edit 400; unknown id 404.
- **Permissions**: employee sees only in-scope clients (incl. others' records), 404 outside; employee with no work sees nothing; can log for own client; cannot log for other clients (404), link an unseen project or unseen content (400), can link own content; author can edit, non-author 403 (canEdit false), admin can edit anyone's, colleague on same client can view but not edit, out-of-scope edit 404; 401 unauthenticated.
- **Search / filter / pagination**: search message, notes, client, project, content topic; filter type+client, project, content (calendar id), added by, date range, follow-ups due; 3 pages without overlap; newest first; out-of-scope client filter returns nothing; limit cap.
- **Connections**: shown on Client 360° and the project detail (project-linked only).

**Frontend hidden-ID test 18/18** (adds communication table, detail, edit form, and a form pre-selecting content by sheet id). **Full backend suite 679/679.** Frontend build clean.

### Known issues / notes
- Follow-up dates are flagged ("Follow-up due" filter and badge) but do not create notifications — not among the requested notification types.
- Communications cannot be deleted (not requested).
- The bell polls every minute; there is no push/WebSocket delivery.
- Screens verified by build, render test and API suites; not yet clicked through in a browser.
- The dev server on :5000 was stopped once more so Prisma could regenerate its client after the migration; nodemon restarted it.
