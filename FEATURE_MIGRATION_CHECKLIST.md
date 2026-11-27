# Feature Migration Checklist

Mark an item complete only after implementation and parity tests against the Express behavior. At analysis stage, inventory means source files were inspected; it does not mean migration is complete.

| Feature | Existing implementation located | Django implementation | Parity tested | Notes |
|---|---:|---:|---:|---|
| Project/frontend/API inventory | Yes | N/A | N/A | Five analysis documents created |
| Django app structure and legacy backend preservation | Yes | Partial | Yes (layout/workspace checks) | Express moved intact to `legacy_backup/backend`; domain app packages exist, most are scaffolding only |
| Django foundation, health and API envelopes | Yes | Yes | Yes (7 Django tests across foundation/auth/client) | No legacy schema migrations; MySQL driver uses PyMySQL for Windows compatibility |
| Health and Google Sheets diagnostics | Yes | No | No | Health DB status and admin-only diagnostic |
| Login/logout/current user/admin check | Yes | Partial | No | Django compatibility routes added; DB-backed parity remains unverified; bcrypt/JWT/attendance behavior needs clone testing |
| Invitation and credential setup/password reset | Yes | No | No | Hashed, single-use credential tokens |
| Users, roles, employee management | Yes | Partial | No (DB unavailable) | User routes, admin/manager scope, invitation/reset/credential setup logic implemented; end-to-end DB checks pending |
| Departments and access rules | Yes | Yes | No (DB unavailable) | List/detail/create/update implemented; official names restricted; live behavior pending |
| Clients, services, overview | Yes | Partial | No (DB unavailable) | Client list/options/detail/overview/create/update/status/delete implemented; data-backed parity pending |
| Projects, membership, detail | Yes | Partial | No (DB unavailable) | CRUD/list/options/member sync/detail routes implemented; full nested response parity and DB validation pending |
| Tasks, comments, history, status/assignment | Yes | Partial | No (DB unavailable) | Main task routes and employee restrictions implemented; workflow notifications and DB-backed parity pending |
| Production deadlines/revision workflow | Yes | No | No | Derived tasks and deadline rules |
| Attendance/session corrections | Yes | Partial | Partial (helpers/route tests only) | Summaries, interval union, stale closure and correction endpoints ported; sweeper and live database parity pending |
| Content Calendar CRUD/workspace/actions | Yes | No | No | Google Sheets integration and cache |
| Content approvals/revisions/production tasks | Yes | No | No | Preserve SMM workflow transitions |
| Dashboard/admin/employee views | Yes | Partial | No (DB unavailable) | Employee assigned-work and admin aggregation endpoints implemented; live DB parity pending |
| Notifications and dedupe/sweeper | Yes | Partial | No (DB unavailable) | User-scoped read/count endpoints implemented; reminder sweep and domain event generation pending |
| Communications and follow-ups | Yes | Partial | No (DB unavailable) | List/create/detail/update, scoped references and author rights implemented; DB verification pending |
| Activity logs | Yes | Partial | No (DB unavailable) | Admin-only read/search/options and domain audit writes implemented; append-only/database behavior pending verification |
| Reports/exports | Yes | No | No | PDF/Excel response and filters |
| Global search | Yes | Partial | No (DB unavailable) | Scoped groups and employee exclusion for non-admin implemented; DB parity pending |
| Frontend contract against Django | Yes | Partial | No (production build passed) | Vite target can be switched with `VITE_API_TARGET`; Express remains default until API parity |
| MySQL data integrity | Prisma schema + dated SQL snapshot inspected | Partial | No | 19 unmanaged Django mappings added from Prisma; prior live introspection rejected credentials and mappings need live DDL verification |
| Deployment and rollback | Partial docs | No | No | Express retained; cutover not authorized/completed |
