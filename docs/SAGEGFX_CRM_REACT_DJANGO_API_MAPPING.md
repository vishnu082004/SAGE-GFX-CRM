# React to Django API mapping

The current frontend service wrappers are in `frontend/src/services/`; API root is configured by `services/api.js`. Django URL includes are in `backend/config/urls.py` and `backend/apps/common/urls.py`. All routes below are API-relative after `/api` unless stated. These mappings come from route/service source, not invented endpoints.

| Frontend page/action | Service | Django path and method | Model/domain | Status |
|---|---|---|---|---|
| Login/refresh/logout/current user | `authApi` | `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/me` | User, Attendance, Activity | Implemented in Django source |
| Employees/options/status/registration | `usersApi` | `/users`, `/users/{id}`, `/users/{id}/status`, role/options/registration routes | User, Role, Department | Implemented in Django source |
| Departments | `departmentsApi` | `/departments`, `/departments/{id}` | Department | Implemented in Django source |
| Clients/detail/overview/status/editor assignment | `clientsApi` | `/clients`, `/clients/{id}`, `/clients/{id}/overview`, `/clients/{id}/status`, `/clients/assigned`, `/clients/editor-options` | Client, client-editor assignment, and authorized relations | Implemented in Django source; editor options and assignments are Admin-only |
| Leads/proposals | `leadsApi` | `/leads`, `/leads/{id}`, `/leads/{id}/proposals`, `/leads/proposals/{id}/status` | Lead, LeadProposal | Implemented; message sending is external and no sender endpoint exists |
| Projects/members/milestones | `projectsApi` | `/projects`, `/projects/{id}`, `/projects/{id}/members`, `/projects/{id}/milestones` | Project, membership, milestone, task status summary, team | Implemented in Django source with assigned-client editor visibility |
| Tasks/status/assignment/comments/history | `tasksApi` | `/tasks`, `/tasks/{id}`, `/tasks/{id}/status`, `/priority`, `/assign`, `/comments`, `/history` | Task and task history | Implemented in Django source |
| Attendance summaries/sessions/correction | `attendanceApi` | `/attendance/me/today`, `/me`, `/daily`, `/monthly`, `/users/{id}`, `/sessions`, `/sessions/{id}` PATCH | Attendance | Implemented; no manual punch endpoint; auth login/logout records sessions |
| Content CRUD/options/diagnostic | `contentApi` | `/content`, `/content/{id}`, `/content/options`, `/content/sync-status` | Content | CRUD implemented; sync-status is read-only Apps Script ping |
| Workspace external actions | content workspace API | `/content/workspace`, `/content/workspace/actions/{action}`, historical route | Google Apps Script / Sheets | Django proxy implemented; requires deployment configuration |
| Approvals/revisions | content approval API | `/content/approvals`, `/content/{id}/approvals`, `/submit`, response/finalize/revision routes | Approval, Revision | Implemented in source |
| Communications | `communicationsApi` | `/communications`, `/communications/{id}` | Communication | Implemented in source |
| Notifications | `notificationsApi` | `/notifications`, unread count, `{id}/read`, `/unread`, `/read-all` | Notification | Implemented in source |
| Activity logs | `activityApi` | `/activity-logs`, options, `{id}` | ActivityLog | Implemented/read-only |
| Dashboards | `dashboardApi`, `clientsApi`, `projectsApi` | `/dashboard/me`, `/dashboard/admin`, `/clients/assigned`, `/projects` | Employee/Admin data plus editor-assigned clients and authorized projects | Implemented in Django source |
| Reports/performance/export | `reportsApi` | `/reports/options`, `/{type}`, `/{type}/export`, `/performance`, `/my-performance` | Aggregates and file output | Implemented in source |
| Global search | search service | `/search?q=...` | Scoped cross-entity search | Implemented in source |
| Health | `healthApi` | `/health` | readiness | Implemented in source |

## Critical action mappings

- **Sheets verification:** React `contentApi.syncStatus()` → GET `/content/sync-status` → admin-only view → `call_apps_script("ping")`; failures return service unavailable. This verifies integration response, not a full synchronization.
- **Proposal delivery:** React creates persisted proposal via `/leads/{id}/proposals`; email/WhatsApp do not call Django. Status updates use proposal status route and are not delivery receipts.
- **Attendance:** auth login creates attendance row; logout closes it. Attendance pages call read/correction routes. No manual clock-in/clock-out route is present.

## Verification classification

"Implemented in Django source" means route/view/service code exists and maps to a model or external adapter. It does not mean production credentials, real SMTP/WhatsApp, Apps Script availability, or live data were verified during this documentation task. Frontend API service wrappers and Django routes should be compared when changing contracts. No email/WhatsApp send endpoint or manual attendance punch endpoint appears in the mapped routes.
