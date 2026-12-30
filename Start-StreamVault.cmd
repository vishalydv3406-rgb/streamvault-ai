@echo off
cd /d "%~dp0"
if not exist node_modules\esbuild call npm ci
if not exist node_modules\esbuild exit /b 1
call npm run build
if errorlevel 1 exit /b 1
set OPEN_BROWSER=1
node server.js
pause
