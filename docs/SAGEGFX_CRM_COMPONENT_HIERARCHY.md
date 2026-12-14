# Component hierarchy

Source: `frontend/src/main.jsx`, `frontend/src/App.jsx`, `frontend/src/layouts/AppLayout.jsx`.

```mermaid
graph TD
  Main[main.jsx: React providers and App]
  App[App.jsx: Browser routes]
  Protected[ProtectedRoute]
  Role[RoleRoute]
  Layout[AppLayout]
  Shell[Sidebar + header + GlobalSearch + NotificationBell + Outlet]
  Pages[Page components]
  Services[API service modules]
  API[Django /api endpoints]
  Main --> App --> Protected --> Layout --> Shell --> Pages
  App --> Role
  Pages --> Services --> API
  Shell --> Services
```

## Shared application components

- **Providers/context:** `AuthContext` (current user, login/logout, refresh and API availability), `ThemeContext`, `ToastContext`.
- **Routing/layout:** `ProtectedRoute`, `RoleRoute`, `AppLayout`, content-calendar department guard.
- **Navigation/global UI:** sidebar links in `AppLayout`, `GlobalSearch`, `NotificationBell`, `ThemeToggle`.
- **Forms:** `EmployeeForm`, `ClientForm`, `ProjectForm`, `TaskForm`, `CommunicationForm`, `ContentForm`.
- **Dialogs/detail:** `Modal`, `ConfirmDialog`, `CorrectSessionDialog`; detail routes include ClientDetail, ProjectDetail, TaskDetail, and EmployeeAttendance. Content details are rendered by the master calendar page.
- **Tables/feedback:** `Pagination`, `SortHeader`, `SearchInput`, `StatusBadge`, `Pill`, `ProgressBar`, `Stat`, `Card`, `States`.
- **Charts:** Recharts-based report/dashboard chart implementations in their page/component modules, with theme defaults in `components/charts/chartTheme.js`.
- **Feature groupings:** `components/content/*`, `components/communications/*`, `components/dashboard/*`.

## Page ownership

| Feature/page | Page-specific component tree (representative) |
|---|---|
| Login/onboarding | Login, EmployeeRegister, CredentialSetup; AuthContext and form/brand components |
| Home/dashboard | Home selects/hosts role dashboard; AdminDashboard, ManagerDashboard, SmmDashboard, EditorDashboard, EmployeeDashboard, and shared chart components |
| Tasks | Tasks + TaskForm + list controls; TaskDetail + comments/history/actions |
| Projects | Projects + ProjectForm; ProjectDetail + milestones/team/related tasks |
| Leads | Leads page, inline lead form and proposal history/form |
| Clients | Clients + ClientForm; ClientDetail and overview sections |
| Content | ContentCalendar + ContentCalendarSubnav; MasterContentCalendar + ContentForm; DepartmentWorkspaces; ClientApprovalCenter |
| Communications | Communications + CommunicationViews + CommunicationForm |
| Employees | Employees + EmployeeForm; EmployeeAttendance |
| Attendance | MyAttendance + AttendanceMonth; Attendance + CorrectSessionDialog; EmployeeAttendance |
| Departments | Departments |
| Reports/performance | Reports, Performance, MyPerformance |
| Activity/notifications | ActivityLogs; Notifications and NotificationBell |

## State and data flow

Pages generally own local query/form/loading/error state and invoke a feature API module. The Axios client handles base URL, bearer token, refresh and response error normalization. Auth/theme/toast are global contexts. API response data is authoritative for persisted records; local React state provides optimistic/editing state and display interaction. Search/filter/pagination may be server-side or client-side depending on the page; see page source. No Redux or global normalized entity store is present in the inspected source.
