@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if not exist "game\package.json" goto failed
if exist "game\dist-web\index.html" if exist "game\dist\src\input\bridge.js" goto ready
pushd "game" || goto failed
call npm.cmd ci --no-audit --no-fund || goto failed
call npm.cmd run build || goto failed
popd
:ready
if /i "%~1"=="--replay" (
    if exist ".venv\Scripts\python.exe" (
        call lab.cmd --game --dual %*
    ) else (
        call :keyboard
    )
) else (
    if exist ".venv\Scripts\python.exe" (
        call pinea.cmd --game %*
    ) else (
        call :keyboard
    )
)
exit /b %errorlevel%
:keyboard
echo Python 3.12 environment not found. Starting keyboard mode instead.
start "MagicDuel game" /D "%~dp0game" cmd /k npm.cmd run dev
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:5173/"
exit /b 0
:failed
echo Game setup failed. Check Git, Node.js and your connection.
pause
exit /b 1
