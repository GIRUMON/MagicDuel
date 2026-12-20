@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if not exist ".venv\Scripts\python.exe" (
    echo Python 3.12 environment missing. See README.md
    pause
    exit /b 1
)
".venv\Scripts\python.exe" -X utf8 -m perception.lab %*
if errorlevel 1 pause
