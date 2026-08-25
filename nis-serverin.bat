@echo off
title SERVERI I LOJES - localhost:3000
cd /d "%~dp0"
echo ============================================
echo   Po nis serverin e lojes...
echo.
echo   Loja hapet te:  http://localhost:3000
echo.
echo   Per ta NDALUAR: mbyll kete dritare (X)
echo ============================================
node server.js
pause
