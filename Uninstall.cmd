@echo off
setlocal
powershell.exe -NoLogo -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0Setup.ps1" -Action Uninstall
set "result=%errorlevel%"
if not "%result%"=="0" pause
exit /b %result%
