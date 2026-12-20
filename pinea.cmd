@echo off
if not exist "%~dp0.venv\Scripts\python.exe" (
  call "%~dp0duel.cmd" --keyboard
  exit /b %errorlevel%
)
call "%~dp0lab.cmd" --pinea 10.121.193.1 --dual %*
