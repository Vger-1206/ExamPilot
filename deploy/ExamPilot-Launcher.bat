@echo off
setlocal enabledelayedexpansion
title ExamPilot

if not exist "%~dp0ExamPilot-Portable.exe" (
    echo [ExamPilot] ERROR: ExamPilot-Portable.exe not found!
    pause
    exit /b 1
)

REM === Check WebView2 Runtime (multiple registry locations) ===
set "WV2_INSTALLED=0"
reg query "HKLM\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8209-3AC13256F91F}" /v pv >nul 2>nul
if %errorlevel% equ 0 set "WV2_INSTALLED=1"
reg query "HKLM\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8209-3AC13256F91F}" /v pv >nul 2>nul
if %errorlevel% equ 0 set "WV2_INSTALLED=1"
REM Check if Edge is installed (includes WebView2)
if exist "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" set "WV2_INSTALLED=1"
if exist "C:\Program Files\Microsoft\Edge\Application\msedge.exe" set "WV2_INSTALLED=1"

if "%WV2_INSTALLED%"=="1" goto :launch

REM === WebView2 not found, auto-install ===
echo [ExamPilot] WebView2 Runtime not detected.

REM Try bundled installer first
set "WV2=%~dp0WebView2Setup.exe"
if not exist "!WV2!" (
    echo [ExamPilot] Downloading WebView2 installer (may take a moment)...
    set "WV2=%TEMP%\WebView2Setup.exe"
    powershell -Command "$p=[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; (New-Object Net.WebClient).DownloadFile('https://go.microsoft.com/fwlink/p/?LinkId=2124703','%TEMP%\WebView2Setup.exe')" >nul 2>&1
    if !errorlevel! neq 0 (
        REM Fallback: try curl
        curl.exe -sL -o "%TEMP%\WebView2Setup.exe" "https://go.microsoft.com/fwlink/p/?LinkId=2124703" >nul 2>&1
    )
)

if not exist "!WV2!" (
    echo [ExamPilot] Download failed. Please install WebView2 manually:
    echo    Step 1: Open https://go.microsoft.com/fwlink/p/?LinkId=2124703
    echo    Step 2: Run the downloaded file
    echo    Step 3: Restart ExamPilot-Launcher.bat
    pause
    exit /b 1
)

echo [ExamPilot] Installing WebView2 (may request admin rights)...
"!WV2!" /install /silent /norestart >nul 2>&1
if %errorlevel% neq 0 (
    powershell -Command "Start-Process '!WV2!' -ArgumentList '/install /silent /norestart' -Verb RunAs -Wait" >nul 2>&1
)
echo [ExamPilot] WebView2 installed! Starting app...

REM === Launch ===
:launch
start "" "%~dp0ExamPilot-Portable.exe"
exit /b 0
