param([int]$Port = 8000)

$ErrorActionPreference = 'Stop'

$backendDir = $PSScriptRoot
$python = Join-Path $backendDir '.venv\Scripts\python.exe'
$envFile = Join-Path $backendDir '.env'
$healthUrl = "http://127.0.0.1:$Port/api/health"
$startupTimeoutSeconds = 90
$mutex = $null
$ownsMutex = $false
$serverProcess = $null
$locationPushed = $false

function Test-CrmApiHealthy {
    try {
        $health = Invoke-RestMethod -Uri $healthUrl -Method Get -TimeoutSec 3
        return ($health.service -eq 'django' -and $health.success -eq $true -and $health.data.api -eq 'ok' -and $health.data.database -eq 'connected')
    } catch {
        return $false
    }
}

function Get-CrmApiHealth {
    try {
        return Invoke-RestMethod -Uri $healthUrl -Method Get -TimeoutSec 3
    } catch {
        return $null
    }
}

function Get-PortListeners([int]$ListenPort) {
    try {
        $processIds = @(Get-NetTCPConnection -LocalPort $ListenPort -State Listen -ErrorAction Stop | Select-Object -ExpandProperty OwningProcess -Unique)
        if ($processIds.Count -gt 0) { return $processIds }
    } catch {
        # Get-NetTCPConnection can be denied by Windows security policy. Use netstat below.
    }

    $processIds = @()
    foreach ($line in (& netstat.exe -ano -p tcp 2>$null)) {
        if ($line -match "^\s*TCP\s+\S+:$ListenPort\s+\S+\s+LISTENING\s+(\d+)\s*$") {
            $processIds += [int]$Matches[1]
        }
    }
    return @($processIds | Select-Object -Unique)
}

function Get-ProcessDetails([int]$ProcessId) {
    try {
        $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId = $ProcessId" -ErrorAction Stop
        return @{ Name = $processInfo.Name; CommandLine = $processInfo.CommandLine }
    } catch {
        try {
            $processInfo = Get-Process -Id $ProcessId -ErrorAction Stop
            return @{ Name = "$($processInfo.ProcessName).exe"; CommandLine = '' }
        } catch {
            return @{ Name = 'unknown process'; CommandLine = '' }
        }
    }
}

function Wait-ForCrmApi([System.Diagnostics.Process]$Process, [int]$TimeoutSeconds) {
    $deadline = [DateTime]::UtcNow.AddSeconds($TimeoutSeconds)
    while ([DateTime]::UtcNow -lt $deadline) {
        if (Test-CrmApiHealthy) { return $true }
        if ($Process -and $Process.HasExited) { return $false }
        Start-Sleep -Seconds 1
    }
    return $false
}

try {
    if (-not (Test-Path -LiteralPath $python -PathType Leaf)) {
        throw "The backend virtual environment is missing its Python executable: $python. Create .venv and install backend/requirements.txt once."
    }
    if (-not (Test-Path -LiteralPath $envFile -PathType Leaf)) {
        throw "Backend configuration is missing: $envFile. Copy .env.example to .env and configure the database and secrets."
    }

    # Use this project's interpreter and settings file even when started from VS Code or another folder.
    $env:VIRTUAL_ENV = Join-Path $backendDir '.venv'
    $env:Path = (Join-Path $env:VIRTUAL_ENV 'Scripts') + [IO.Path]::PathSeparator + $env:Path
    $env:DJANGO_SETTINGS_MODULE = 'config.settings'
    $env:DJANGO_ENV_FILE = $envFile
    Push-Location $backendDir
    $locationPushed = $true

    # Serialize startup so simultaneous VS Code folder-open tasks cannot launch duplicate servers.
    $mutex = New-Object System.Threading.Mutex -ArgumentList $false, "Local\SageGFX_CRM_Django_$Port"
    try {
        $ownsMutex = $mutex.WaitOne([TimeSpan]::FromSeconds($startupTimeoutSeconds))
    } catch [System.Threading.AbandonedMutexException] {
        $ownsMutex = $true
    }
    if (-not $ownsMutex) {
        throw "Timed out waiting for another Sage GFX CRM startup check. Inspect port 8000 and try again."
    }

    $listeners = @(Get-PortListeners -ListenPort $Port)
    if ($listeners.Count -gt 0) {
        if (Test-CrmApiHealthy) {
            Write-Host "Sage GFX Django API and database are already healthy at $healthUrl. Reusing the existing server."
            return
        }

        $apiHealth = Get-CrmApiHealth
        if ($apiHealth -and $apiHealth.service -eq 'django') {
            throw "Django is responding on port $Port, but its database is not healthy (reported: $($apiHealth.data.database)). Check backend/.env and the database service. No process was stopped."
        }

        foreach ($listenerId in $listeners) {
            $details = Get-ProcessDetails -ProcessId ([int]$listenerId)
            if ($details.Name -match '^python(w)?\.exe$') {
                Write-Host "A Python service is starting on port 8000 (PID $listenerId); waiting for the Sage GFX API health check."
                if (Wait-ForCrmApi -Process $null -TimeoutSeconds $startupTimeoutSeconds) {
                    Write-Host "Sage GFX Django API is healthy at $healthUrl. Reusing the existing server."
                    return
                }
                throw "Python process $listenerId owns port $Port, but the Sage GFX API did not become healthy. Check that process before restarting; it was not stopped."
            }
            throw "Port $Port is occupied by $($details.Name) (PID $listenerId), and it is not a healthy Sage GFX Django server. Close that application or change its port; it was not stopped."
        }
    }

    Write-Host 'Checking Django configuration and database connection (read only)...'
    & $python manage.py check
    if ($LASTEXITCODE -ne 0) {
        throw 'Django system checks failed. Review the errors above; the server was not started.'
    }

    $databaseCheck = @'
import os
import django
django.setup()
from django.conf import settings
from django.db import connection
database = settings.DATABASES["default"]
print("Database engine:", database["ENGINE"])
print("MySQL URL configured:", bool(os.environ.get("CRM_DATABASE_URL")))
print("Django signing secret configured:", bool(settings.SECRET_KEY))
if not settings.SECRET_KEY:
    raise SystemExit("DJANGO_SECRET_KEY or JWT_SECRET must be set in backend/.env")
if not os.environ.get("JWT_SECRET"):
    raise SystemExit("JWT_SECRET must be set in backend/.env")
try:
    connection.ensure_connection()
    with connection.cursor() as cursor:
        cursor.execute("SELECT 1")
        cursor.fetchone()
except Exception as error:
    print("Database connection failed:", type(error).__name__)
    raise SystemExit(2)
print("Database connection: OK")
'@
    $databaseOutput = $databaseCheck | & $python - 2>&1
    $databaseExitCode = $LASTEXITCODE
    $databaseOutput | ForEach-Object { Write-Host $_ }
    if ($databaseExitCode -ne 0) {
        throw 'The configured database is unavailable. Check CRM_DATABASE_URL, the MySQL service, database name, and credentials in backend/.env. No migrations or database writes were run.'
    }
    if (($databaseOutput -join "`n") -match 'MySQL URL configured: False') {
        Write-Warning 'CRM_DATABASE_URL is not set. Django is using its configured local SQLite database; set CRM_DATABASE_URL in backend/.env to use the MySQL development clone.'
    }

    Write-Host 'Checking that the database schema is current (read only)...'
    & $python manage.py migrate --check
    if ($LASTEXITCODE -ne 0) {
        throw 'Database migrations are pending. Apply them explicitly with: .\.venv\Scripts\python.exe manage.py migrate --noinput (from the backend directory). No migrations or database writes were run.'
    }

    Write-Host "Starting Sage GFX Django API on http://127.0.0.1:$Port ..."
    $serverProcess = Start-Process -FilePath $python `
        -ArgumentList "manage.py runserver 127.0.0.1:$Port --noreload" `
        -WorkingDirectory $backendDir -NoNewWindow -PassThru

    if (-not (Wait-ForCrmApi -Process $serverProcess -TimeoutSeconds $startupTimeoutSeconds)) {
        if (-not $serverProcess.HasExited) {
            $serverProcess.Kill()
            $serverProcess.WaitForExit()
        }
        throw "Django did not return a healthy API and database response within $startupTimeoutSeconds seconds. Check the startup output and backend/.env."
    }

    Write-Host "Sage GFX Django API and database are healthy at $healthUrl."
} catch {
    Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
} finally {
    if ($ownsMutex -and $mutex) {
        try { $mutex.ReleaseMutex() } catch { }
    }
    if ($mutex) { $mutex.Dispose() }
    if ($locationPushed) { Pop-Location }
}

# Keep this task terminal attached to the server. The mutex is released once health is confirmed,
# so later folder-open tasks can reuse the API without creating another process.
if ($serverProcess) {
    $serverProcess.WaitForExit()
    if ($serverProcess.ExitCode -ne 0) {
        throw "Django stopped unexpectedly with exit code $($serverProcess.ExitCode)."
    }
}
