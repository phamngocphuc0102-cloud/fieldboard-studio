@echo off
setlocal
set "PATH=C:\Users\phamn\.local\nodejs;%PATH%"
cd /d "%~dp0"

if not exist "node_modules" (
  echo Installing dependencies...
  call npm install
)

if not exist ".next" (
  echo Building application...
  call npm run build
)

echo Starting FieldBoard on http://localhost:3000 ...
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3000"
call npm run start
