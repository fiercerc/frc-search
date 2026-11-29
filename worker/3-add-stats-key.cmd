@echo off
title Fierce RC chat - make the stats key
cd /d "%~dp0"
echo This makes a private key for your Chat Stats page and saves it inside Cloudflare (encrypted).
echo Run this AFTER 1-put-chat-online.
echo.
echo STEP 1. Making your key...
node stats-key-helper.cjs
if errorlevel 1 echo    Could not make a key. Tell Claude what this window says.
echo.
echo STEP 2. When it asks for the secret value below, RIGHT-CLICK once to paste the key, then press Enter.
echo         Nothing shows as you paste. That is normal.
echo.
call "..\frc-hub\node_modules\.bin\wrangler.cmd" secret put STATS_KEY
echo.
echo STEP 3. Now save the key in your password manager: make an entry named Fierce RC chat stats
echo         and paste (Ctrl+V) the key as the password. Do it before you copy anything else.
echo.
echo STEP 4. Open your stats page and paste the same key:
echo         https://frc-chat.pete-2fb.workers.dev/stats
echo.
echo To change the key later, just run this file again.
echo Done. You can close this window and tell Claude.
pause
