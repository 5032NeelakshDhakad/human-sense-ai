@echo off
setlocal
cd /d "%~dp0"
title HUMAN SENSE AI - Local Host Server

if not exist ".venv\Scripts\python.exe" (
    echo [ERROR] Python virtual environment not found at .venv\Scripts\python.exe
    pause
    exit /b 1
)

echo ========================================================
echo   HUMAN SENSE AI - Starting Local Host on Port 8000
echo ========================================================
echo Initializing FastAPI, MediaPipe PoseLandmarker, and ML Models...
echo.

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start_human_sense_ai.ps1"
if errorlevel 1 (
    echo.
    echo [ERROR] HUMAN SENSE AI stopped with an error.
    pause
)
