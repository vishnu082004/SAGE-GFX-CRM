# Project structure

The repository keeps the React client and Django API as separate applications.
The frontend is organized by technical layer; the backend is organized by
business domain. Keep these boundaries when adding or updating features.

## Frontend

```text
frontend/
+-- public/                  Static files served as-is (icons, theme bootstrap)
+-- src/
|   +-- assets/               Imported images and brand assets
|   +-- components/           Reusable UI, grouped by shared domain where useful
|   |   +-- communications/
|   |   +-- content/
|   |   +-- dashboard/
|   |   +-- leads/
|   |   +-- smm/
|   +-- constants/            Shared labels and department definitions
|   +-- context/              React providers for auth, theme, and notifications
|   +-- hooks/                Shared React hooks
|   +-- layouts/              App-wide page chrome and navigation
|   +-- pages/                Route-level screens
|   +-- routes/               Authentication and role route guards
|   +-- services/             API clients grouped by resource
|   +-- styles/               Global theme and UI styles
|   +-- utils/                Shared formatting and transformation helpers
|   +-- App.jsx               Route declarations
|   +-- main.jsx              React entry point and provider composition
+-- tests/                    Frontend integration and regression checks
+-- index.html                Vite HTML entry point
+-- vite.config.js            Dev server and API proxy configuration
```

Place screens in `pages/`, reusable UI in `components/`, resource requests in
`services/`, and cross-screen hooks or helpers in `hooks/` or `utils/`. Keep
feature-specific UI together in a component subdirectory when it has multiple
related files. Keep route access checks in `routes/` and declare routes in
`App.jsx`.

## Backend

```text
backend/
+-- config/                   Django settings, root URLs, ASGI, and WSGI
+-- apps/
|   +-- authentication/       Login, tokens, and permission helpers
|   +-- users/                User and employee endpoints
|   +-- departments/          Department endpoints
|   +-- clients/              Client endpoints
|   +-- leads/                Lead endpoints
|   +-- projects/             Project endpoints
|   +-- tasks/                Task workflows and endpoints
|   +-- attendance/           Attendance endpoints
|   +-- content/              Content calendar and workspace integration
|   +-- communications/       Client communication records
|   +-- notifications/        Notification endpoints
|   +-- activity/             Activity log endpoints
|   +-- dashboard/            Role-specific dashboard APIs
|   +-- reports/              Reporting APIs
|   +-- search/               Global search API
|   +-- common/               Shared models, health, middleware, exceptions,
|                             migrations, and management commands
+-- .env.example              Backend configuration template
+-- manage.py                 Django command entry point
+-- requirements.txt          Python dependencies
+-- start-crm.ps1             Local backend startup checks and launcher
```

Keep endpoint and business logic in the owning domain app. Put genuinely
cross-domain behavior in `common/`; model schema changes belong in its Django
migrations. Place each app's tests in that app's `tests/` directory. Keep
environment-specific values in `.env`, based on `.env.example`, and out of
source code.

## Repository-level folders

```text
docs/                         Architecture, API, operations, and migration docs
google-apps-script/           Optional Apps Script source and deployment notes
legacy_backup/backend/        Preserved legacy backend; not the active API
scripts/                      Repository development helpers
```

Do not place generated output, local databases, virtual environments, or
installed dependencies in source directories. Build output and local runtime
files are ignored by Git.
