$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ProjectRoot
Write-Host "Starting HUMAN SENSE AI (Backend + UI) at http://localhost:8000 ..." -ForegroundColor Cyan
Start-Process "http://localhost:8000"
& "$ProjectRoot\.venv\Scripts\uvicorn.exe" backend.main:app --host 127.0.0.1 --port 8000
