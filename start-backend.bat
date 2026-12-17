@echo off
REM Starts the FastAPI backend on http://localhost:8000
REM Uses your real Python 3.11 directly (the plain "python" command points to another tool's venv).
set "PY=%LOCALAPPDATA%\Programs\Python\Python311\python.exe"
if not exist "%PY%" set "PY=python"
cd /d "%~dp0backend"
"%PY%" -m uvicorn app.main:app --reload --port 8000
