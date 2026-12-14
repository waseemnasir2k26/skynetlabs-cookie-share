@echo off
title SkynetLabs Cookie Share - install
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0cookie-share.ps1" install
pause
