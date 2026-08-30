@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================
echo   前端跨端技术周报 · 一键生成
echo   （首次运行会自动安装 playwright + Chromium）
echo ============================================
call npm run gen
echo.
pause
