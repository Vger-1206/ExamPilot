param(
    [switch]$Install
)

$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$cStep = "Cyan"; $cOk = "Green"; $cWarn = "Yellow"; $cErr = "Red"; $cDim = "DarkGray"; $cTime = "Magenta"

function Step($num, $msg) {
    if ($num) { Write-Host "`n[$num/3] " -ForegroundColor $cStep -NoNewline }
    Write-Host $msg -ForegroundColor "White"
}
function Info($msg) { Write-Host "   $msg" -ForegroundColor $cDim }

# ---- Environment check ----
# Desktop build needs MSVC toolchain (VS Build Tools or Visual Studio)
# Try to find vcvarsall.bat to set up the MSVC environment
$vcvars = @(
    "C:\Program Files\Microsoft Visual Studio\2022\Community\VC\Auxiliary\Build\vcvarsall.bat",
    "C:\Program Files\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvarsall.bat",
    "C:\Program Files (x86)\Microsoft Visual Studio\2019\BuildTools\VC\Auxiliary\Build\vcvarsall.bat",
    "C:\Program Files (x86)\Microsoft Visual Studio\2019\Community\VC\Auxiliary\Build\vcvarsall.bat"
) | Where-Object { Test-Path $_ } | Select-Object -First 1

if (-not $vcvars) {
    Write-Host "`n[WARN] Visual Studio Build Tools not found." -ForegroundColor $cWarn
    Write-Host "   Desktop installer requires MSVC for resource compilation." -ForegroundColor $cWarn
    Write-Host "   Install from: https://visualstudio.microsoft.com/visual-cpp-build-tools/" -ForegroundColor $cWarn
    Write-Host "   (Select 'Desktop development with C++' workload)" -ForegroundColor $cWarn
    Write-Host "`n   Falling back to 'cargo build' with GNU target (limited)..." -ForegroundColor $cWarn
    $useGnu = $true
} else {
    $useGnu = $false
    Info "MSVC environment: $vcvars"
}

$totalStart = Get-Date

# ---- Step 1: Build Rust (desktop native) ----
Step 1 "Build Rust library (desktop)"
$stepStart = Get-Date
Push-Location "$projectRoot\src-tauri"
if ($useGnu) {
    # GNU build (may fail without dlltool)
    cargo build 2>&1 | ForEach-Object { $line = $_.ToString(); if ($line -match "error|Error") { Write-Host "   $line" -ForegroundColor $cErr } elseif ($line -match "Compiling|Finished") { Write-Host "   $line" -ForegroundColor $cDim } }
} else {
    # MSVC build with proper environment
    cmd /c "`"$vcvars`" x64 && cargo build --target x86_64-pc-windows-msvc" 2>&1 | ForEach-Object { $line = $_.ToString(); if ($line -match "error|Error") { Write-Host "   $line" -ForegroundColor $cErr } elseif ($line -match "Compiling|Finished") { Write-Host "   $line" -ForegroundColor $cDim } }
}
Pop-Location
Write-Host "   elapsed: " -NoNewline -ForegroundColor $cDim
Write-Host ("{0:N1}s" -f ((Get-Date) - $stepStart).TotalSeconds) -ForegroundColor $cTime

# ---- Step 2: Build Windows installer ----
Step 2 "Build Windows installer"
$stepStart = Get-Date
Push-Location $projectRoot
if ($useGnu) {
    npx tauri build 2>&1 | ForEach-Object { Write-Host "   $_" -ForegroundColor $cDim }
} else {
    cmd /c "`"$vcvars`" x64 && npx tauri build --target x86_64-pc-windows-msvc" 2>&1 | ForEach-Object { Write-Host "   $_" -ForegroundColor $cDim }
}
if ($LASTEXITCODE -ne 0) { Write-Host "[ERROR] Desktop build failed" -ForegroundColor $cErr; exit 1 }
Pop-Location
Write-Host "   elapsed: " -NoNewline -ForegroundColor $cDim
Write-Host ("{0:N1}s" -f ((Get-Date) - $stepStart).TotalSeconds) -ForegroundColor $cTime

# ---- Summary ----
$totalElapsed = (Get-Date) - $totalStart
$bundlesDir = "$projectRoot\src-tauri\target\release\bundle"
Write-Host "`n" + ("=" * 50) -ForegroundColor $cDim
Write-Host "BUILD COMPLETE" -ForegroundColor $cOk -NoNewline
Write-Host "  total time: " -NoNewline -ForegroundColor $cDim
Write-Host ("{0:N1}s" -f $totalElapsed.TotalSeconds) -ForegroundColor $cTime

if (Test-Path "$bundlesDir\msi") { Get-ChildItem "$bundlesDir\msi\*.msi" | ForEach-Object { $size = $_.Length / 1MB; Info ("MSI: $($_.FullName) ({0:N1} MB)" -f $size) } }
if (Test-Path "$bundlesDir\nsis") { Get-ChildItem "$bundlesDir\nsis\*.exe" | ForEach-Object { $size = $_.Length / 1MB; Info ("EXE: $($_.FullName) ({0:N1} MB)" -f $size) } }

Write-Host "`n   Tip: Run 'npx tauri dev' for development testing" -ForegroundColor $cDim
Write-Host "   Requires: Visual Studio Build Tools for MSVC installer" -ForegroundColor $cDim
