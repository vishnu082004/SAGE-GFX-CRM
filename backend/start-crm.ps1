$ErrorActionPreference = 'Stop'
$backendDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$python = Join-Path $backendDir '.venv\Scripts\python.exe'

if (-not (Test-Path -LiteralPath $python)) {
    throw "Backend virtual environment not found at $python. Create it and install backend/requirements.txt first."
}

Push-Location $backendDir
try {
    & $python manage.py migrate --noinput
    if ($LASTEXITCODE -ne 0) { throw 'Django database migrations failed.' }

    & $python manage.py initialize_crm
    if ($LASTEXITCODE -ne 0) { throw 'CRM initialization failed.' }

    & $python manage.py runserver 127.0.0.1:8000
} finally {
    Pop-Location
}
