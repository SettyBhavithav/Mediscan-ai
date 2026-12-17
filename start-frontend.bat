@echo off
REM Starts the website on http://localhost:5173
cd /d "%~dp0frontend"
if not exist node_modules (
  echo Installing packages, first time only...
  call npm install
)
call npm run dev
