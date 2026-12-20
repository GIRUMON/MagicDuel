@echo off
cd /d "%~dp0perception\audio" || exit /b 1
setlocal
if exist "%~dp0.venv\Scripts\python.exe" set "PATH=%~dp0.venv\Scripts;%PATH%"
python -X utf8 voice_panel.py
if errorlevel 1 pause
