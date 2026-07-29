@echo off
setlocal enabledelayedexpansion
title ExamPilot

set "APP_DIR=%~dp0"
set "APP_EXE=%APP_DIR%ExamPilot-Portable.exe"

if not exist "!APP_EXE!" (
    echo [ExamPilot] ERROR: ExamPilot-Portable.exe not found in %APP_DIR%
    pause
    exit /b 1
)

REM === Option 1: Fixed Version WebView2 bundled ===
if exist "!APP_DIR!webview2\msedgewebview2.exe" (
    set "WEBVIEW2_BROWSER_EXECUTABLE_FOLDER=!APP_DIR!webview2"
    goto :launch
)

REM === Option 2: System WebView2 (check registry) ===
set "WV2=0"
reg query "HKLM\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" /v pv >nul 2>nul
if !errorlevel! equ 0 set "WV2=1"
if "!WV2!"=="0" (
    reg query "HKCU\Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" /v pv >nul 2>nul
    if !errorlevel! equ 0 set "WV2=1"
)
if "!WV2!"=="1" goto :launch

REM === Option 3: Auto-download + install WebView2 ===
echo [ExamPilot] WebView2 Runtime not detected.
echo.
echo To make this app portable, you have two options:
echo.
echo   Option A (recommended): Download Fixed Version runtime
echo     https://developer.microsoft.com/microsoft-edge/webview2/
echo     Select: Fixed Version ^> x64 ^> Download
echo     Extract the .cab to "webview2" folder next to this launcher
echo.
echo   Option B: Install WebView2 Runtime (one-time, needs admin)
echo     https://go.microsoft.com/fwlink/p/?LinkId=2124703
echo.
echo After completing either option, run this launcher again.
echo.
pause
exit /b 0

:launch
echo [ExamPilot] Starting...
start "" "!APP_EXE!"
exit /b 0
