@echo off
title SkynetLabs Cookie Share - open file
rem Drop a .skcookie file on this icon, or double-click to use the newest one in Downloads.
if "%~1"=="" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0cookie-share.ps1" open
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0cookie-share.ps1" open "%~1"
)
pause
