@echo off
title Transform Salon - Backend and Demo OTP
cd /d "%~dp0server"
echo Starting the backend. Keep this window open to see demo OTPs.
echo.
call npm run dev
echo.
echo Backend stopped. Check any error above.
pause
