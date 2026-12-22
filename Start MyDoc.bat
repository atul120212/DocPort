@echo off
setlocal
title MyDoc - Local Website
pushd "%~dp0" || exit /b 1
echo Starting MyDoc...
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 22 or newer, then reopen this file.
  goto failed
)
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)"
if errorlevel 1 (
  echo Update Node.js to version 22 or newer.
  goto failed
)
where pnpm.cmd >nul 2>&1
if errorlevel 1 (
  echo Preparing pnpm for this session...
  call npm.cmd exec --yes --package=pnpm@10.33.2 -- cmd.exe /d /c call "%~f0" %*
  if errorlevel 1 goto failed
  popd
  exit /b 0
)
if not exist "node_modules\next\dist\bin\next" goto install
if not exist "node_modules\@nestjs\core\package.json" goto install
if not exist "node_modules\@supabase\auth-js\package.json" goto install
if not exist "node_modules\dotenv\package.json" goto install
goto launch
:install
echo Installing project dependencies. This can take a few minutes...
call pnpm.cmd install --frozen-lockfile
if errorlevel 1 goto failed
:launch
node scripts\start-local.cjs %*
if errorlevel 1 goto failed
popd
exit /b 0
:failed
echo.
echo MyDoc could not start. Check the message above.
if /i not "%~1"=="--check" pause
popd
exit /b 1
