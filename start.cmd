@echo off
cd /d "%~dp0perception\joycon" || exit /b 1
setlocal
if exist "%~dp0.venv\Scripts\python.exe" set "PATH=%~dp0.venv\Scripts;%PATH%"
python panel.py
if errorlevel 1 pause
