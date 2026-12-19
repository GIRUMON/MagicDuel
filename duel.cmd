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
    call lab.cmd --game --dual %*
) else (
    call pinea.cmd --game %*
)
exit /b %errorlevel%
:failed
echo Game setup failed. Check Git, Node.js and your connection.
pause
exit /b 1
