@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if not exist ".local\teammate\game\package.json" (
    git fetch origin dev/game || goto failed
    git worktree add --detach .local/teammate 82e8d59f0fbb242227c9f557034aec36c483249e || goto failed
)
if exist ".local\teammate\game\dist-web\index.html" if exist ".local\teammate\game\dist\src\input\bridge.js" goto ready
pushd ".local\teammate\game" || goto failed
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
