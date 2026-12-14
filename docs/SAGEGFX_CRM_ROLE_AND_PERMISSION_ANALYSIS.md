# Role and permission analysis

## Roles represented in current source

- `admin`: company-wide management / SUPER_ADMIN equivalent in existing docs and route policies.
- `department_manager`: management actions scoped to their department; frontend labels may call this Admin account type in login selection.
- `employee`: employee-scoped data and permitted work actions.

## Enforcement layers

`ProtectedRoute` requires authentication; `RoleRoute` controls selected route entry and sidebar visibility is a usability filter. Backend DRF permissions, view checks, and service scoping are authoritative. Django authentication reconstructs a user from existing role/user rows and endpoint views inspect role and department. Frontend controls must not be treated as security boundaries.

## Notable scoped operations

| Area | Observed rule |
|---|---|
| Google Sheets diagnostics | `content_sync_status` is admin-only |
| Department workspaces | five active departments; non-admin access limited by own department, with SMM workspace coordination rule; write requires admin or own department manager |
| Historical workspaces | admin only and limited to named historical tabs |
| Attendance | personal summary for current user; daily/monthly/session administration and correction protected by role checks |
| Reports/performance | company reports are management-scoped; personal performance is tied to authenticated user |
| Clients/projects/tasks | signed-in routes can be shared while backend filters/permissions scope rows and writes |
| Activity | read-only audit route with management restriction |
| Notifications | user-scoped list/read operations |

## Department requirement

The frontend department constants contain five separate values: SEO, SMM, Web Development, Videography, Video Editing. These align by identity with the requested five-team structure. No code guarantees the requested headcounts (3, 2, 6, 1, 3); headcounts are database facts. The canonical strings should not be merged or silently renamed.

## Limits

Exact permission behavior is endpoint-specific. See `backend/apps/*/views.py`, serializers and services, plus route guards in `frontend/src/App.jsx`. Do not infer that a hidden button protects the corresponding API. This report describes authorization code, not a penetration test.
