@echo off
title Fierce RC order lookup - put online
cd /d "%~dp0"
echo Putting the order lookup feed online...
call "..\frc-hub\node_modules\.bin\wrangler.cmd" deploy > deploy-log.txt 2>&1
type deploy-log.txt
echo.
echo Finished. Leave this window open and tell Claude.
pause
