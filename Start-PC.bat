@echo off
cd /d "%~dp0"
python start-pc.py
if errorlevel 1 py start-pc.py
pause
