@echo off
rem Double-click: the on-device version on this computer (no image leaves it), see scripts/dev.py.
cd /d "%~dp0"
python scripts\dev.py --device %*
if errorlevel 1 pause
