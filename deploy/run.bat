@echo off
setlocal
title ExamPilot

set "APP_DIR=%~dp0"
set "APP_EXE=%APP_DIR%ExamPilot-Portable.exe"

if not exist "%APP_EXE%" (
    echo Error: ExamPilot-Portable.exe not found
    pause
    exit /b 1
)

start "" "%APP_EXE%"
exit /b 0
