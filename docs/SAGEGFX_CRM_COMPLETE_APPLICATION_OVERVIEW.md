# SageGFX CRM application overview

## Scope and source layout

This report describes the repository as checked out, not the monolithic source filename named in the supplied prompt. That file is absent. The live React app is split across `frontend/src/App.jsx`, `pages/`, `components/`, `layouts/`, `context/`, `hooks/`, and `services/`. The backend in `backend/` is Django REST Framework; `legacy_backup/backend/` preserves the former Express/Prisma service. The current API mapping and architecture notes are also recorded in `docs/frontend-backend-api-map.md` and `docs/architecture.md`.

There are more than 15 routed page components, and several page paths are role- or department-gated. The prompt's fifteen page labels do not exactly match the route catalog. This report documents the actual route/page implementation and identifies the requested 15 business areas by their closest current page(s). No live database or external Google deployment was contacted as part of this documentation pass.

## Entry, shell, and route structure

- `frontend/src/main.jsx` mounts React and providers; `frontend/src/App.jsx` declares the routes.
- `ProtectedRoute` gates authenticated routes; `RoleRoute` gates management routes.
- `AppLayout` contains the sidebar/navigation, global search, notification bell, theme control, content outlet, and toast integration.
- `AuthContext`, `ThemeContext`, and `ToastContext` provide session, theme, and transient notices.
- API calls use `frontend/src/services/api.js` and module-specific service wrappers; backend routes mount under `/api/` through `backend/config/urls.py` and `backend/apps/common/urls.py`.

### Current route/page catalog

`App.jsx` routes include Login, EmployeeRegister, CredentialSetup, Unauthorized, Home, Employees, Departments, Clients and ClientDetail, Projects and ProjectDetail, Tasks and TaskDetail, MyAttendance, Attendance and EmployeeAttendance, ContentCalendar, MasterContentCalendar, ClientApprovalCenter, DepartmentWorkspaces, Notifications, Communications, ActivityLogs, EmployeeDashboard, Reports, Performance, MyPerformance, Leads. Some are selected by role or account type at the `/` route rather than being separate navigation links.

## Requested business areas mapped to actual pages

| Requested area | Current page(s) | Implementation shape |
|---|---|---|
| Dashboard | `Home`, `AdminDashboard`, `EmployeeDashboard` | API-backed summaries; role-selected dashboard components |
| Tasks | `Tasks`, `TaskDetail` | API-backed list, filters, details, updates, comments/history |
| Projects | `Projects`, `ProjectDetail` | API-backed project list/detail, milestones and related work |
| Leads/proposals | `Leads` | Persisted lead/proposal records; outbound message handoff is external |
| Clients | `Clients`, `ClientDetail` | API-backed directory and client overview |
| Content calendar | `ContentCalendar`, `MasterContentCalendar`, `DepartmentWorkspaces`, `ClientApprovalCenter` | Distinct CRM calendar records, Apps Script workspaces and approval workflow |
| Communications | `Communications` | Persisted communication records |
| Employees | `Employees`, `EmployeeRegister`, `CredentialSetup` | Directory and onboarding/credential flows |
| My attendance | `MyAttendance` | Read-only personal server summary; login/logout create/close sessions |
| Attendance overview | `Attendance`, `EmployeeAttendance` | Admin daily/month/session views and corrections |
| Departments | `Departments` | Department directory and real relation counts |
| Performance | `Performance`, `MyPerformance` | API-backed report views |
| Reports | `Reports` | API report data and file export |
| Activity logs | `ActivityLogs` | Read-only API-backed audit records |
| Notifications | `Notifications`, `NotificationBell` | Persisted user notifications and unread state |

## Three high-priority behavior findings

Key source locations: route declarations and department calendar guard are in `frontend/src/App.jsx` (route table and `DepartmentContentCalendar`); sidebar visibility is in `frontend/src/layouts/AppLayout.jsx` (navigation section definitions); content headers/state/actions are in `frontend/src/pages/ContentCalendar.jsx` lines 9-15, 44 onward, 75 onward, 250 onward, and 337 onward; proposal save/status/draft handlers are in `frontend/src/pages/Leads.jsx` lines 63-84; personal attendance fetch/display is in `frontend/src/pages/MyAttendance.jsx` lines 14-44; login session creation is in `backend/apps/authentication/services.py` lines 100-150, with logout/close logic later in that file; Sheets diagnostic is `backend/apps/content/views.py` lines 164-170 and the HTTPS/secret adapter is `backend/apps/content/google_sheets.py`.

### Google Sheets

`ContentCalendar`'s **Refresh CRM** calls `contentApi.list({refresh:'true'})`; it reloads records from the CRM API and is not itself proof of a live Sheets read. The page separately offers **Verify Sheets connection** to admins, which calls `/content/sync-status`; Django calls the configured Apps Script `ping` and validates a response. Spreadsheet-backed department workspaces use the Apps Script adapter for actual read/write actions. The five-column CRM calendar API is backed by Django content records; its response shape exposes sheet-compatible fields. See `frontend/src/pages/ContentCalendar.jsx`, `backend/apps/content/views.py`, `backend/apps/content/google_sheets.py`, and `google-apps-script/content-calendar/`.

Thus the Google integration exists in source, but successful connection is environment/deployment-dependent. A successful ping verifies configuration/connectivity; it does not prove that the main calendar's master records have been synchronized in both directions. The application has no generic timeout-only "sync now" behavior in this page.

### Proposal delivery

`Leads` saves lead and proposal records through API calls. Email opens a `mailto:` draft and WhatsApp opens a `wa.me` draft; a user must send in that external application. **Mark sent externally** changes the CRM proposal status and records the sent marker; it does not send a message. No CRM SMTP or WhatsApp provider delivery is evidenced by these handlers. See `frontend/src/pages/Leads.jsx` and `frontend/src/services/leadsApi.js`.

### Attendance

`MyAttendance` is a read-only view and explicitly says attendance is recorded automatically at login/logout. Django authentication creates a persistent `attendance` row and activity event on login; logout closes the row and calculates duration. Refresh-token validity is tied to the open attendance session. Admin reporting and session correction use attendance API endpoints. No manual check-in/out button or browser session timer is the authoritative attendance mechanism. See `frontend/src/pages/MyAttendance.jsx`, `frontend/src/pages/Login.jsx`, `backend/apps/authentication/services.py`, `backend/apps/attendance/`.

## Persistence and roles

The Django API reads/writes the existing MySQL schema through Django models and compatibility SQL where required. The app uses access/refresh JWTs, API role and department checks, and service-level scoping. Frontend-hidden navigation is not the security boundary. Existing role vocabulary includes admin, department_manager and employee. Current department constants are five distinct departments: SEO, SMM, Web Development, Videography, Video Editing. The requested headcounts (3, 2, 6, 1, 3) are not enforced or fabricated by the frontend; actual counts come from employee records.

## Known scope limits

This is source-level documentation, not a live operational certification. Availability of environment variables, DB contents, Apps Script deployment, email client, and WhatsApp are external state. Exact dynamic sample rows and KPI values depend on the current database. See the detailed page, functionality, and API mapping reports in this folder.
