$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ProjectRoot

$PythonExe = Join-Path $ProjectRoot ".venv\Scripts\python.exe"
$MplDir = Join-Path $ProjectRoot "storage\.mplconfig"
New-Item -ItemType Directory -Force -Path $MplDir | Out-Null
$env:MPLCONFIGDIR = $MplDir

# Check if already running on port 8000
$alreadyRunning = $false
try {
    $resp = Invoke-WebRequest -Uri "http://127.0.0.1:8000/api/health" -TimeoutSec 2 -UseBasicParsing
    if ($resp.StatusCode -eq 200) {
        $alreadyRunning = $true
    }
} catch {
    $alreadyRunning = $false
}

if ($alreadyRunning) {
    Write-Host "HUMAN SENSE AI is already running at http://localhost:8000" -ForegroundColor Green
    Start-Process "http://localhost:8000"
    exit 0
}

# Launch a background waiter that opens the browser ONLY once /api/health returns 200
Start-Job -ScriptBlock {
    for ($i = 0; $i -lt 45; $i++) {
        Start-Sleep -Milliseconds 800
        try {
            $r = Invoke-WebRequest -Uri "http://127.0.0.1:8000/api/health" -TimeoutSec 2 -UseBasicParsing
            if ($r.StatusCode -eq 200) {
                Start-Process "http://localhost:8000"
                break
            }
        } catch {
            # Still booting
        }
    }
} | Out-Null

Write-Host "Launching server at http://localhost:8000 ..." -ForegroundColor Cyan
Write-Host "Keep this window open while using HUMAN SENSE AI. Press Ctrl+C to stop." -ForegroundColor DarkGray
& $PythonExe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
