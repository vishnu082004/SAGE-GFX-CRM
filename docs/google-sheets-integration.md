# Google Sheets Content Calendar setup

## Google-side deployment

The Apps Script source is in `google-apps-script/content-calendar`. This update
keeps the current spreadsheet, Apps Script deployment, URL, and credentials.

1. Open the existing spreadsheet, then choose **Extensions > Apps Script**.
2. Update the existing project files from `google-apps-script/content-calendar`.
   Enable **Show appsscript.json manifest file** in Project Settings if needed.
   Leave `SPREADSHEET_ID`, `SHARED_SECRET`, execution identity, and access
   settings unchanged.
3. Under **Deploy > Manage deployments**, edit the existing web app deployment
   and select a new version. Do not create another deployment. Keep its current
   URL and access settings.
4. Keep the existing values in `legacy_backup/backend/.env` and restart the backend after
   deploying. Do not print or rotate the URL or secret for this schema change.

The backend configuration uses these existing values:

   ```env
   GOOGLE_APPS_SCRIPT_URL=https://script.google.com/macros/s/ACTUAL_DEPLOYMENT_ID/exec
   GOOGLE_APPS_SCRIPT_SECRET=<same value as SHARED_SECRET>
   GOOGLE_APPS_SCRIPT_TIMEOUT_MS=45000
   ```

   Keep the actual URL and secret out of terminal output and source control.

The integration uses the existing spreadsheet, deployment, and `Content Calendar`
tab. The active tab must have exactly these five headers, in order:
`ID | Content Date | Client | Platform | Topic`.

The normal health check is read-only and never creates tabs or modifies
headers.

## PowerShell checks

Run from the repository root. First test the deployed `doGet`; read the URL from
`.env` without printing it:

```powershell
$urlLine = Get-Content legacy_backup/backend/.env | Where-Object { $_ -match '^GOOGLE_APPS_SCRIPT_URL=' } | Select-Object -First 1
$webAppUrl = $urlLine.Substring('GOOGLE_APPS_SCRIPT_URL='.Length).Trim()
$getResult = Invoke-RestMethod -Method Get -Uri $webAppUrl -TimeoutSec 45
$getResult
```

Expected `doGet` response: `ok: true` with service `sage-crm-content-calendar`.
An HTML error page or 404 indicates a wrong, stale, or inaccessible deployment.

Sign in through the CRM as an administrator and use the resulting access token
in the current PowerShell session (do not paste it into a shared transcript):

```powershell
$token = '<admin access token>'
$headers = @{ Authorization = "Bearer $token" }
Invoke-RestMethod http://localhost:5000/api/health/google-sheets -Headers $headers
Invoke-RestMethod 'http://localhost:5000/api/content?month=2026-11&refresh=true' -Headers $headers
```

The diagnostic endpoint reports `CONNECTION_SUCCESS` only after the backend
has authenticated to Apps Script, opened the configured spreadsheet, found the
expected tab, and verified every header. The list response should contain the
sheet-backed content items in the CRM's normal API envelope. Use `refresh=true`
to bypass the content cache and verify a live read.

For a simpler reachability-only check from PowerShell, `Invoke-RestMethod` on
the `/exec` URL returns the same JSON health response as `doGet`. The backend
diagnostic requires a valid admin token and exercises the secret-authenticated
POST `ping` request.

## Diagnostic codes

- `CONFIG_MISSING`: one or both backend settings are blank or too short.
- `INVALID_WEB_APP_URL`: URL is not an HTTPS Apps Script `/macros/s/<id>/exec` URL.
- `DEPLOYMENT_NOT_FOUND`: Google returned HTTP 404; deploy a fresh web app and
  use its URL.
- `UNAUTHORIZED`: Google denied the web app request, or Apps Script rejected
  the shared secret. Confirm **Anyone** access and that both secret settings
  match exactly.
- `GOOGLE_REDIRECT_ERROR`: Google returned HTML or a non-JSON redirect target.
  Check deployment URL, deployment access, and the deployed version.
- `SPREADSHEET_NOT_FOUND`: `SPREADSHEET_ID` is absent, invalid, or inaccessible
  to the account that deployed the app.
- `SHEET_NOT_FOUND`: the spreadsheet lacks the exact `Content Calendar` tab.
- `SHEET_INVALID`: the tab has missing or mismatched headers.
- `GOOGLE_SCRIPT_ERROR`: Apps Script returned a server or quota error.
- `CONNECTION_SUCCESS`: authenticated ping and sheet structure verification passed.

Apps Script web apps commonly return HTTP 200 even for an application error;
the JSON `ok` and `error.code` values identify that case. The backend never logs
the URL, secret, response body, or authorization token.
## Department calendar data

Department ownership remains in the CRM mirror and does not add a column to
the fixed five-column `Content Calendar` tab. Department planning workspaces
use their existing separate tabs and API; they do not change the legacy
Content Calendar structure.

