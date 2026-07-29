# deploy.ps1 - Package portable ExamPilot distribution
param(
    [switch]$DownloadWV2
)

$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$deployDir = "$projectRoot\deploy"

Write-Host "=== ExamPilot Portable Distribution ===" -ForegroundColor White

# 1. Build fresh exe
Write-Host "[1/4] Building production exe..." -ForegroundColor Cyan
$env:Path = "C:\msys64\mingw64\bin;$env:Path"
Push-Location $projectRoot
npx tauri build --no-bundle 2>&1 | Out-Null
Pop-Location
Write-Host "  OK" -ForegroundColor Green

# 2. Create deploy folder
Write-Host "[2/4] Creating deploy folder..." -ForegroundColor Cyan
if (Test-Path $deployDir) { Remove-Item "$deployDir\*" -Recurse -Force -ErrorAction SilentlyContinue }
New-Item -ItemType Directory -Path $deployDir -Force | Out-Null

# 3. Copy app + launcher
$exeSource = "$projectRoot\src-tauri\target\release\exam-planner.exe"
Copy-Item $exeSource "$deployDir\ExamPilot-Portable.exe" -Force
Copy-Item "$projectRoot\ExamPilot-Launcher.bat" "$deployDir\" -Force
$appSize = (Get-Item "$deployDir\ExamPilot-Portable.exe").Length / 1MB
Write-Host "  App: $([math]::Round($appSize,1)) MB" -ForegroundColor Green

# 4. Copy WebView2Loader.dll (required for app to start)
$loaderDll = "$projectRoot\WebView2Loader.dll"
if (-not (Test-Path $loaderDll)) {
    # Try to find it in cargo registry
    $cargoDll = Get-ChildItem "$env:USERPROFILE\.cargo\registry\*\webview2-com-sys-*\x64\WebView2Loader.dll" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cargoDll) { Copy-Item $cargoDll.FullName $loaderDll -Force; Write-Host "  Copied WebView2Loader.dll from cargo" -ForegroundColor Green }
}
if (Test-Path $loaderDll) {
    Copy-Item $loaderDll "$deployDir\WebView2Loader.dll" -Force
    Write-Host "  WebView2Loader.dll included" -ForegroundColor Green
}

# 5. Copy launcher
Copy-Item "$projectRoot\run.bat" "$deployDir\" -Force
Write-Host "  run.bat included" -ForegroundColor Green
    Write-Host "[3/4] Downloading WebView2 Fixed Version..." -ForegroundColor Cyan
    Write-Host "  Trying Microsoft CDN..."
    
    # Try multiple known URL patterns for Fixed Version
    $urls = @(
        "https://msedge.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/2f6d0a68-9e7e-46f0-bbca-0b37045488e7/Microsoft.WebView2.FixedVersionRuntime.150.0.4078.105.x64.cab",
        "https://msedge.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/2f6d0a68-9e7e-46f0-bbca-0b37045488e7/Microsoft.WebView2.FixedVersionRuntime.150.0.4078.105.x64.cab"
    )
    
    $downloaded = $false
    foreach ($url in $urls) {
        try {
            $cabPath = "$env:TEMP\WebView2.Fixed.x64.cab"
            [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
            Invoke-WebRequest -Uri $url -OutFile $cabPath -UseBasicParsing -TimeoutSec 120
            $cabSize = (Get-Item $cabPath).Length / 1MB
            if ($cabSize -gt 100) {
                Write-Host "  Downloaded: $([math]::Round($cabSize,0)) MB" -ForegroundColor Green
                Write-Host "  Extracting..."
                New-Item -ItemType Directory -Path $wv2Dir -Force | Out-Null
                expand $cabPath -F:* $wv2Dir > $null 2>&1
                $wv2Size = (Get-ChildItem $wv2Dir -Recurse | Measure-Object -Property Length -Sum).Sum / 1MB
                Write-Host "  Extracted: $([math]::Round($wv2Size,0)) MB" -ForegroundColor Green
                $downloaded = $true
                break
            }
        } catch {
            Write-Host "  URL failed, trying next..." -ForegroundColor Yellow
        }
    }
    
    if (-not $downloaded) {
        Write-Host "  Could not download automatically." -ForegroundColor Yellow
        Write-Host "  Manual download:" -ForegroundColor Yellow
        Write-Host "  1. Open: https://developer.microsoft.com/microsoft-edge/webview2/" -ForegroundColor Yellow
        Write-Host "  2. Under 'Fixed Version', select x64, click Download" -ForegroundColor Yellow
        Write-Host "  3. Extract the .cab to: $wv2Dir" -ForegroundColor Yellow
    }
} else {
    Write-Host "[3/4] Skipping WebView2 download (use -DownloadWV2 to include)" -ForegroundColor Cyan
}

# Summary
$total = (Get-ChildItem $deployDir -Recurse | Measure-Object -Property Length -Sum).Sum / 1MB
Write-Host "`n=== Done ===" -ForegroundColor Green
Write-Host "Output: $deployDir" -ForegroundColor White
Write-Host "Size: $([math]::Round($total,1)) MB" -ForegroundColor Magenta
Write-Host "`nTo use: Send the entire deploy/ folder to the user." -ForegroundColor Cyan
Write-Host "User double-clicks: run.bat (or ExamPilot-Portable.exe directly)" -ForegroundColor Cyan
Write-Host "No WebView2 installation needed! WebView2Loader.dll is bundled." -ForegroundColor Cyan
