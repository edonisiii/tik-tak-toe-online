@echo off
title TUNELI CLOUDFLARE - Linku Publik
echo ============================================
echo   Po nis tunelin e internetit...
echo.
echo   Linku publik (https://....trycloudflare.com)
echo   do te shfaqet poshte ketij mesazhi.
echo   Kopjoje dhe ndaje me miqte!
echo.
echo   Per ta NDALUAR: mbyll kete dritare (X)
echo ============================================
"C:\Program Files (x86)\cloudflared\cloudflared.exe" tunnel --url http://localhost:3000 --no-autoupdate
pause
