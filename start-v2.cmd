@echo off
rem Double-click: version 2, with the api4.ai garment detector helping Gemini. See README.
cd /d "%~dp0"
python scripts\dev.py --v2 %*
if errorlevel 1 pause
