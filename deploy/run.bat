@echo off
setlocal enabledelayedexpansion
title ExamPilot

REM ============================================
REM  ExamPilot 考公任务清单 - 一键启动
REM  自动检测 WebView2，缺失则自动安装
REM ============================================

set "APP_EXE=%~dp0ExamPilot-Portable.exe"

if not exist "%APP_EXE%" (
    echo [ExamPilot] Error: ExamPilot-Portable.exe not found in %~dp0
    pause
    exit /b 1
)

REM === Step 1: Check WebView2 ===
reg query "HKLM\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" /v pv >nul 2>nul
if %errorlevel% equ 0 goto :launch
reg query "HKCU\Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" /v pv >nul 2>nul
if %errorlevel% equ 0 goto :launch

echo [ExamPilot] WebView2 not found. Attempting automatic installation...
echo.

REM === Step 2: Download WebView2 Runtime ===
set "WV2=%TEMP%\WebView2Setup.exe"
if not exist "!WV2!" (
    echo [ExamPilot] Downloading WebView2 Runtime from Microsoft...
    powershell -Command "& {[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; (New-Object Net.WebClient).DownloadFile('https://go.microsoft.com/fwlink/p/?LinkId=2124703', '%TEMP%\WebView2Setup.exe')}" >nul 2>&1
    if !errorlevel! neq 0 (
        powershell -Command "Invoke-WebRequest -Uri 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile '%TEMP%\WebView2Setup.exe' -UseBasicParsing" >nul 2>&1
    )
)

if not exist "!WV2!" (
    echo [ExamPilot] Download failed. Trying backup method...
    REM Fallback: use the offline download URL
    powershell -Command "Invoke-WebRequest -Uri 'https://msedge.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/2f6d0a68-9e7e-46f0-bbca-0b37045488e7/MicrosoftEdgeWebview2Setup.exe' -OutFile '%TEMP%\WebView2Setup.exe' -UseBasicParsing" >nul 2>&1
)

if not exist "!WV2!" (
    echo [ExamPilot] ============================================
    echo [ExamPilot] Unable to download automatically.
    echo [ExamPilot] Please manually download WebView2 Runtime:
    echo [ExamPilot]   1. Open: https://go.microsoft.com/fwlink/p/?LinkId=2124703
    echo [ExamPilot]   2. Run the downloaded file (one-time setup)
    echo [ExamPilot]   3. Then run this launcher again
    echo [ExamPilot] ============================================
    start https://go.microsoft.com/fwlink/p/?LinkId=2124703
    pause
    exit /b 1
)

REM === Step 3: Install WebView2 ===
echo [ExamPilot] Installing WebView2 Runtime...
"!WV2!" /install /silent /norestart >nul 2>&1
if %errorlevel% neq 0 (
    REM Try with admin rights
    powershell -Command "Start-Process '!WV2!' -ArgumentList '/install /silent /norestart' -Verb RunAs -Wait" >nul 2>&1
)

REM Verify install
reg query "HKLM\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" /v pv >nul 2>nul
if %errorlevel% equ 0 (
    echo [ExamPilot] WebView2 installed successfully!
) else (
    echo [ExamPilot] Install may have failed. Trying to launch anyway...
)

REM === Step 4: Launch App ===
:launch
echo [ExamPilot] Starting ExamPilot...
start "" "%APP_EXE%"
exit /b 0
