@echo off
title NDALO GJITHCKA
echo ============================================
echo   Po ndalon serverin e lojes dhe tunelin...
echo ============================================
taskkill /f /im cloudflared.exe >nul 2>&1
if %errorlevel%==0 (echo   [OK] Tuneli u ndalua.) else (echo   [INFO] Tuneli nuk ishte duke xhiruar.)
taskkill /f /im node.exe >nul 2>&1
if %errorlevel%==0 (echo   [OK] Serveri i lojes u ndalua.) else (echo   [INFO] Serveri nuk ishte duke xhiruar.)
echo.
echo   Gjithcka u ndalua. Mund te mbyllsh kete dritare.
timeout /t 3 >nul
