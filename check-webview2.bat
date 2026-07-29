@echo off
echo ExamPilot - WebView2 Diagnostic Tool
echo =======================================
echo.

REM Check registry
echo [1/4] Checking WebView2 registry key...
reg query "HKLM\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" /v pv 2>nul
if %errorlevel% equ 0 (
    echo   Status: INSTALLED
) else (
    echo   Status: NOT FOUND
)
echo.

echo [2/4] Checking WebView2Loader.dll...
if exist "%SystemRoot%\System32\WebView2Loader.dll" (
    echo   System32: FOUND
) else (
    echo   System32: MISSING
)
if exist "%SystemRoot%\SysWOW64\WebView2Loader.dll" (
    echo   SysWOW64: FOUND
) else (
    echo   SysWOW64: MISSING
)
echo.

echo [3/4] Checking Edge browser...
if exist "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" (
    echo   Edge: INSTALLED
) else (
    echo   Edge: NOT FOUND
)
echo.

echo [4/4] Checking Edge WebView2 runtime files...
if exist "C:\Program Files (x86)\Microsoft\Edge\Application\*\msedgewebview2.exe" (
    echo   msedgewebview2.exe: FOUND
) else (
    echo   msedgewebview2.exe: NOT FOUND
)
echo.

echo =======================================
echo If WebView2 registry is found but DLL is missing:
echo Download and install:
echo   https://go.microsoft.com/fwlink/p/?LinkId=2124703
echo.
pause
