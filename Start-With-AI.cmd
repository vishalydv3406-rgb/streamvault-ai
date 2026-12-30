@echo off
cd /d "%~dp0"
if not exist node_modules\esbuild call npm ci
if not exist node_modules\esbuild exit /b 1
set OPEN_BROWSER=1
call npm run ai
pause
