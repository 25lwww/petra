@echo off
title Petra Release Build
cd /d "%~dp0"
echo [*] Building Petra (release)...
call npm run build:release
pause
