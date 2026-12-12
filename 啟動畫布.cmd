@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
set "FACTORY_NODE=node"
where node >nul 2>nul
if errorlevel 1 set "FACTORY_NODE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
"%FACTORY_NODE%" --version >nul 2>nul
if errorlevel 1 (
  echo This project requires Node.js 22 or later.
  pause
  exit /b 1
)
"%FACTORY_NODE%" "%~dp0server.mjs" --open
if errorlevel 1 pause
