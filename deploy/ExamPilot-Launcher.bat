@echo off
setlocal enabledelayedexpansion
title ExamPilot

set "APP_DIR=%~dp0"
set "APP_EXE=%APP_DIR%ExamPilot-Portable.exe"

if not exist "!APP_EXE!" (
    echo [ExamPilot] Error: ExamPilot-Portable.exe not found
    pause
    exit /b 1
)

REM === Check WebView2 availability ===
REM Method 1: Fixed Version bundled
if exist "!APP_DIR!webview2\msedgewebview2.exe" (
    set "WEBVIEW2_BROWSER_EXECUTABLE_FOLDER=!APP_DIR!webview2"
    goto :launch
)

REM Method 2: Registry check (WebView2 Runtime installed)
set "WV2=0"
reg query "HKLM\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" /v pv >nul 2>nul
if !errorlevel! equ 0 set "WV2=1"
if "!WV2!"=="0" (
    reg query "HKCU\Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" /v pv >nul 2>nul
    if !errorlevel! equ 0 set "WV2=1"
)

if "!WV2!"=="1" goto :launch

REM === WebView2 not found ===
echo [ExamPilot] ========================================
echo [ExamPilot] WebView2 Runtime not detected.
echo [ExamPilot] 
echo [ExamPilot] This app uses Microsoft Edge WebView2 to display its interface.
echo [ExamPilot] WebView2 was previously installed but the core file (WebView2Loader.dll)
echo [ExamPilot] is missing from your system. This can happen if a cleanup tool or
echo [ExamPilot] system update removed it.
echo [ExamPilot] 
echo [ExamPilot] Fix: Download and run WebView2 Runtime (one-time, 2MB, 5 seconds):
echo [ExamPilot]   https://go.microsoft.com/fwlink/p/?LinkId=2124703
echo [ExamPilot] 
echo [ExamPilot] After install, run this launcher again.
echo [ExamPilot] ========================================
echo.
pause
exit /b 1

:launch
start "" "!APP_EXE!"
exit /b 0
