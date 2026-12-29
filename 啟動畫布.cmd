@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
set "FACTORY_NODE=node"
"%FACTORY_NODE%" -e "new (require('node:sqlite').DatabaseSync)(':memory:').close()" >nul 2>nul
if errorlevel 1 set "FACTORY_NODE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
"%FACTORY_NODE%" -e "new (require('node:sqlite').DatabaseSync)(':memory:').close()" >nul 2>nul
if errorlevel 1 (
  echo 請安裝支援內建 SQLite 的 Node.js 版本，例如 Node.js 24，再重新開啟。
  pause
  exit /b 1
)
"%FACTORY_NODE%" "%~dp0server.mjs" --open
if errorlevel 1 pause
