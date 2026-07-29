@echo off
setlocal enabledelayedexpansion

title ExamPilot 考公任务清单
chcp 65001 >nul

echo ========================================
echo   ExamPilot 考公任务清单 - 便携版
echo ========================================
echo.

REM === Step 1: 检测 WebView2 Runtime ===
reg query "HKLM\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8209-3AC13256F91F}" /v pv >nul 2>nul
if %errorlevel% equ 0 (
    goto :launch
)

reg query "HKLM\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8209-3AC13256F91F}" /v pv >nul 2>nul
if %errorlevel% equ 0 (
    goto :launch
)

REM === Step 2: 自动安装 WebView2 ===
echo [ExamPilot] WebView2 Runtime 未检测到，正在自动安装...
echo.
echo   (仅首次运行需要，约 5-10 秒)
echo.

if exist "%~dp0WebView2Setup.exe" (
    set "WV2_PATH=%~dp0WebView2Setup.exe"
) else (
    echo [ExamPilot] 正在下载 WebView2 安装程序...
    set "WV2_PATH=%TEMP%\WebView2Setup.exe"
    powershell -Command "try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -Uri 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile '%TEMP%\WebView2Setup.exe' -UseBasicParsing } catch { exit 1 }" 2>nul
    if !errorlevel! neq 0 (
        echo [ExamPilot] 下载失败，请手动安装 WebView2:
        echo    https://go.microsoft.com/fwlink/p/?LinkId=2124703
        echo.
        pause
        exit /b 1
    )
)

echo [ExamPilot] 正在安装，请稍候...
"!WV2_PATH!" /install /silent /norestart >nul 2>&1
if %errorlevel% neq 0 (
    echo [ExamPilot] 安装可能需要管理员权限，尝试以管理员身份运行...
    echo.
    echo   请在弹出的窗口中点击"是(Y)"
    echo.
    powershell -Command "Start-Process '!WV2_PATH!' -ArgumentList '/install /silent /norestart' -Verb RunAs -Wait"
)

echo [ExamPilot] WebView2 安装完成！

REM === Step 3: 启动应用 ===
:launch
echo [ExamPilot] 正在启动应用...
start "" "%~dp0ExamPilot-Portable.exe"
exit /b 0
