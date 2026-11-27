# Existing API Documentation and Django Mapping

## Conventions

The Express router is mounted at `/api`. Most responses use `{success, message, data}`; list endpoints commonly include pagination metadata. Errors are centrally normalized. Authentication is `Authorization: Bearer <JWT>` except login and initial credential setup. Exact validation, role rules, query semantics, and response fields are defined by the corresponding existing route, validator, controller, service, and tests; this document does not claim wire-level equivalence has been implemented in Django.

## Route inventory

| Prefix | Observed methods and paths | Migration owner |
|---|---|---|
| `/api/health` | `GET /api/health`, `GET /api/health/google-sheets` | Health and integration diagnostics; second endpoint is authenticated and admin-only |
| `/api/auth` | `POST /login`, `POST /credential-setup`, `POST /logout`, `GET /me`, `GET /admin-check` | Django initial handlers: login/logout/me/admin-check. Credential setup remains pending. |
| `/api/departments` | `GET /`, `GET /:id`, `POST /`, `PUT /:id` | Department app; admin writes |
| `/api/users` | `GET /roles`, `GET /options`, `GET /`, `POST /`, `GET /:id`, `PUT /:id`, `PATCH /:id`, `POST /:id/password-reset` | Users app; admin/department manager scoping, invitation/reset flows |
| `/api/clients` | `GET /`, `GET /options`, `GET /:id`, `GET /:id/overview`, `POST /`, `PUT /:id`, `PATCH /:id/status`, `DELETE /:id` | Clients app; admin-only mutations; delete constraints |
| `/api/projects` | `GET /`, `GET /options`, `GET /:id`, `GET /:id/detail`, `POST /`, `PUT /:id`, `PUT /:id/members`, `DELETE /:id` | Projects app; membership and scoped visibility |
| `/api/tasks` | `GET /`, `GET /:id`, `GET /:id/comments`, `GET /:id/history`, `POST /:id/comments`, `PUT /:id`, `PATCH /:id/status`, `POST /`, `PATCH /:id/priority`, `PATCH /:id/assign`, `DELETE /:id` | Tasks/production apps; status transitions, history, comments, authorization |
| `/api/dashboard` | `GET /me`, `GET /admin` | Dashboard app; caller-only employee scope and admin-only organization metrics |
| `/api/attendance` | `GET /me/today`, `GET /me`, `GET /daily`, `GET /monthly`, `GET /users/:userId`, `GET /sessions`, `PATCH /sessions/:id` | Attendance app; timezone and audit parity. Own routes require auth; all remaining routes admin-only |
| `/api/content` | `GET /`, `GET /production-deadline`, `GET /options`, `GET /workspace`, `GET /workspace/actions/:action`, `POST /workspace`, `POST /workspace/actions/:action`, `POST /`, `GET /:id`, `PUT /:id`, `DELETE /:id`, `POST /:id/actions/:action` | Content app and Google Sheets adapter; most complex workflow |
| `/api/notifications` | `GET /`, `GET /unread-count`, `PATCH /read-all`, `PATCH /:id/read`, `PATCH /:id/unread` | Notifications app and scheduled service |
| `/api/communications` | `GET /`, `POST /`, `GET /:id`, `PUT /:id` | Communications app |
| `/api/activity-logs` | `GET /options`, `GET /`, `GET /:id` | Activity app; preserve audit history |
| `/api/reports` | `GET /options`, `GET /:type`, `GET /:type/export` (`employee`, `client`, `department`) | Reports app; file response compatibility |
| `/api/search` | Authenticated `GET /` with query validation (`q`, optional `limit`, optional comma-separated `types`) | Search app; scoped cross-entity results |

The 14 feature routers declare 82 method/path patterns, plus the two health routes. Dynamic content workspace and workflow action paths are validated against explicit action allowlists in `legacy_backup/backend/src/routes/content.routes.js`. For request schemas, role middleware, handlers, and exact response envelopes, the authoritative source remains `legacy_backup/backend/src/routes/*.routes.js`, `src/validators/*.js`, `src/controllers/*.js`, and `src/services/*.js`.

## Frontend API consumers

Shared client: `frontend/src/services/api.js`. Feature clients: `authApi.js`, `usersApi.js`, `departmentsApi.js`, `clientsApi.js`, `projectsApi.js`, `tasksApi.js`, `attendanceApi.js`, `contentApi.js`, `contentWorkspaceApi.js`, `notificationsApi.js`, `communicationsApi.js`, `activityApi.js`, `reportsApi.js`, and `dashboardApi.js`. These should retain `/api` paths and response assumptions wherever possible; the Vite proxy target is the main development connection setting.

## Endpoint migration rules

Before replacing the proxy target, capture every method/path, query/body schema, role requirement, success/error envelope, sorting/filtering/pagination behavior, and side effect from source and tests. Implement Django routes under the same `/api` prefix. Use compatibility tests comparing Express and Django responses on an isolated database snapshot. Do not count an endpoint as migrated because a URL returns HTTP 200.

## Django implementation status

Implemented in `backend/apps/`: `GET /api/health`; JSON 404 handling; JSON validation/server error envelopes; `POST /api/auth/login`; `POST /api/auth/logout`; `GET /api/auth/me`; and `GET /api/auth/admin-check`. Five database-free Django tests cover health, 404, login validation, bcrypt `$2a$` verification, and JWT claim format. The auth views read/write existing tables directly but have not been validated against a development clone. All other routes remain Express-only. Vite can point at Django through `VITE_API_TARGET`; Express remains its default.
