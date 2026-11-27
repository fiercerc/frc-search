@echo off
title Fierce RC order lookup - add the Shift4Shop keys
cd /d "%~dp0"
echo This saves your two Shift4Shop API keys inside Cloudflare (encrypted).
echo They are the same two keys the hub uses. Nothing shows on screen as you paste. That is normal.
echo.
echo FIRST KEY: the Shift4Shop PRIVATE KEY. Paste it and press Enter.
call "..\frc-hub\node_modules\.bin\wrangler.cmd" secret put S4S_PRIVATE_KEY
echo.
echo SECOND KEY: the Shift4Shop TOKEN. Paste it and press Enter.
call "..\frc-hub\node_modules\.bin\wrangler.cmd" secret put S4S_TOKEN
echo.
echo Done. You can close this window and tell Claude.
pause
