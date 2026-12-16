@echo off
chcp 65001 >nul
title 手势流体
cd /d "%~dp0.."

set "NODE_EXE=node"
where node >nul 2>nul
if not errorlevel 1 goto run
if exist "%ProgramFiles%\nodejs\node.exe" (
  set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
  goto run
)
echo.
echo  [错误] 没有找到 Node.js。请先安装 Node.js（https://nodejs.org），再重新双击 start.bat。
echo.
pause
exit /b 1

:run
"%NODE_EXE%" server.mjs --open
echo.
pause
