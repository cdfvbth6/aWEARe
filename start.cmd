@echo off
rem Double-click: the whole app on this computer (api + web), see scripts/dev.py and README.
cd /d "%~dp0"
python scripts\dev.py %*
if errorlevel 1 pause
