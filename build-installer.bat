@echo off
setlocal
cd /d "%~dp0"
title CGamer Bot Manager - Build Installer

echo ==============================================
echo CGamer Bot Manager - Windows x64 installer
echo ==============================================

where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js is not installed or is not in PATH.
  echo Install the current Node.js LTS from https://nodejs.org/ and reopen this file.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo ERROR: npm was not found. Reinstall Node.js LTS with npm included.
  pause
  exit /b 1
)

for /f "tokens=1 delims=." %%v in ('node -p "process.versions.node"') do set "NODE_MAJOR=%%v"
if not defined NODE_MAJOR (
  echo ERROR: Could not detect Node.js version.
  node -v
  pause
  exit /b 1
)
if %NODE_MAJOR% LSS 20 (
  echo ERROR: Node.js 20 or newer is required. Current version:
  node -v
  pause
  exit /b 1
)

echo.
echo [1/3] Installing dependencies...
call npm ci --no-audit --no-fund
if errorlevel 1 goto failed

echo.
echo [2/3] Testing and building Windows x64 installer...
call npm run build
if errorlevel 1 goto failed

echo.
echo [3/3] Verifying installer and update metadata...
call npm run verify:release
if errorlevel 1 goto failed

echo.
echo BUILD COMPLETE. Installer should be in the dist folder.
if exist "%~dp0dist" explorer "%~dp0dist"
pause
exit /b 0

:failed
echo.
echo BUILD FAILED. Check the error messages above.
echo Make sure your internet connection is available during npm install.
pause
exit /b 1
