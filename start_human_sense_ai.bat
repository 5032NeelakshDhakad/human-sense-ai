@echo off
setlocal
cd /d "%~dp0"
echo Starting HUMAN SENSE AI on http://localhost:8000 ...
start "" "http://localhost:8000"
".venv\Scripts\uvicorn.exe" backend.main:app --host 127.0.0.1 --port 8000
