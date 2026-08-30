@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================
echo   Crossplatform Weekly Report - one-click gen
echo   (first run installs playwright + Chromium)
echo ============================================
call npm run gen
echo.
pause
