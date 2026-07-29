param(
    [switch]$Install,
    [string]$AdbPath = ""
)

$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path

# Console colors
$cStep = "Cyan"; $cOk = "Green"; $cWarn = "Yellow"; $cErr = "Red"; $cDim = "DarkGray"; $cTime = "Magenta"

function Step($num, $msg) {
    if ($num) { Write-Host "`n[$num/4] " -ForegroundColor $cStep -NoNewline }
    Write-Host $msg -ForegroundColor "White"
}

function Info($msg) { Write-Host "   $msg" -ForegroundColor $cDim }

# ---- Environment ----
$javaHome = "C:\Users\Admin\.jdks\corretto-18.0.2"
if (-not (Test-Path "$javaHome\bin\java.exe")) { Write-Host "[ERROR] Java 18 not found: $javaHome" -ForegroundColor $cErr; exit 1 }
$env:JAVA_HOME = $javaHome
$env:PATH = "$javaHome\bin;$env:PATH"
Info "JAVA_HOME = $javaHome"

$totalStart = Get-Date

# ---- Step 1: Build Rust (if needed) ----
Step 1 "Build Rust library (aarch64)"

$stepStart = Get-Date
$rustTarget = "aarch64-linux-android"
$srcLib = "$projectRoot\src-tauri\target\$rustTarget\debug\libexam_planner_lib.so"

# Check if frontend files are newer than the .so (forces Rust rebuild to embed new frontend)
$needRebuild = -not (Test-Path $srcLib)
if (-not $needRebuild) {
    $soTime = (Get-Item $srcLib).LastWriteTime
    $frontendFiles = Get-ChildItem -Path "$projectRoot\src" -Recurse -File
    foreach ($f in $frontendFiles) {
        if ($f.LastWriteTime -gt $soTime) {
            $needRebuild = $true
            Info "Frontend changed: $($f.Name) (newer than .so), forcing Rust rebuild"
            Remove-Item $srcLib -Force
            break
        }
    }
}

if ($needRebuild) {
    Info "Compiling Rust library (embeds latest frontend) using Tauri CLI..."
    # Use Tauri CLI to compile (it sets the right config, avoiding devUrl)
    # Tauri CLI will fail at symlink on Windows, but .so is already compiled
    Push-Location "$projectRoot"
    $tauriOutput = npx tauri android build --debug 2>&1
    $tauriExitCode = $LASTEXITCODE
    Pop-Location
    
    # Show build output
    $tauriOutput | ForEach-Object {
        $line = $_.ToString()
        if ($line -match "Compiling|Finished|warning|error") { Write-Host "   $line" -ForegroundColor $cDim }
    }
    
    if ($tauriExitCode -ne 0) {
        Info "Tauri CLI symlink step failed (expected on Windows), continuing with manual steps..."
    }
} else {
    Info "Rust library and frontend are up to date, skipping"
}

Write-Host "   elapsed: " -NoNewline -ForegroundColor $cDim
Write-Host ("{0:N1}s" -f ((Get-Date) - $stepStart).TotalSeconds) -ForegroundColor $cTime

# ---- Step 2: Copy .so to jniLibs ----
Step 2 "Copy .so to jniLibs (bypass Windows symlink restriction)"

$stepStart = Get-Date
$jniDst = "$projectRoot\src-tauri\gen\android\app\src\main\jniLibs\arm64-v8a"
if (-not (Test-Path $jniDst)) { New-Item -ItemType Directory -Path $jniDst -Force | Out-Null }
Copy-Item -Path $srcLib -Destination "$jniDst\libexam_planner_lib.so" -Force
Info "Copied: libexam_planner_lib.so -> jniLibs/arm64-v8a/"

Write-Host "   elapsed: " -NoNewline -ForegroundColor $cDim
Write-Host ("{0:N1}s" -f ((Get-Date) - $stepStart).TotalSeconds) -ForegroundColor $cTime

# ---- Step 3: Copy frontend to assets ----
Step 3 "Copy frontend assets"

$stepStart = Get-Date
$assetsDir = "$projectRoot\src-tauri\gen\android\app\src\main\assets"
if (-not (Test-Path $assetsDir)) { New-Item -ItemType Directory -Path $assetsDir -Force | Out-Null }

$srcDir = "$projectRoot\src"
$copied = 0
Get-ChildItem -Path $srcDir -File | ForEach-Object {
    Copy-Item -Path $_.FullName -Destination "$assetsDir\$($_.Name)" -Force
    $copied++
}
Info "Copied $copied files (index.html, app.js, styles.css)"

Write-Host "   elapsed: " -NoNewline -ForegroundColor $cDim
Write-Host ("{0:N1}s" -f ((Get-Date) - $stepStart).TotalSeconds) -ForegroundColor $cTime

# ---- Step 4: Gradle build (arm64-v8a only) ----
Step 4 "Gradle build APK (arm64-v8a only)"

$stepStart = Get-Date
$androidDir = "$projectRoot\src-tauri\gen\android"
Push-Location $androidDir

$gradleArgs = @(
    "assembleArm64Debug",
    "--build-cache",
    "--parallel",
    "-PabiList=arm64-v8a",
    "-ParchList=arm64",
    "-PtargetList=aarch64"
)

$output = & ".\gradlew" $gradleArgs 2>&1
$exitCode = $LASTEXITCODE

$output | ForEach-Object {
    $line = $_.ToString()
    if ($line -match "BUILD SUCCESSFUL") { Write-Host "   $line" -ForegroundColor $cOk }
    elseif ($line -match "FAILED") { Write-Host "   $line" -ForegroundColor $cErr }
    elseif ($line -match "error") { Write-Host "   $line" -ForegroundColor $cErr }
    elseif ($line -match "warning") { Write-Host "   $line" -ForegroundColor $cWarn }
}

Pop-Location

$elapsed = (Get-Date) - $stepStart
Write-Host "   gradle elapsed: " -NoNewline -ForegroundColor $cDim
Write-Host ("{0:N1}s" -f $elapsed.TotalSeconds) -ForegroundColor $cTime

# ---- Summary ----
$totalElapsed = (Get-Date) - $totalStart
$apkPath = "$androidDir\app\build\outputs\apk\arm64\debug\app-arm64-debug.apk"

Write-Host "`n" + ("=" * 50) -ForegroundColor $cDim
Write-Host "BUILD COMPLETE" -ForegroundColor $cOk -NoNewline
Write-Host "  total time: " -NoNewline -ForegroundColor $cDim
Write-Host ("{0:N1}s" -f $totalElapsed.TotalSeconds) -ForegroundColor $cTime

if (Test-Path $apkPath) {
    $size = (Get-Item $apkPath).Length / 1MB
    Info ("APK: $apkPath ({0:N1} MB)" -f $size)
    Info "TIP: run .\build.ps1 -Install to auto-install on connected device"
}

# ---- Optional: Install ----
if ($Install) {
    Step $null "Install APK on device"
    if (-not $AdbPath) {
        $candidates = @("$env:ANDROID_HOME\platform-tools\adb.exe", "$env:ANDROID_SDK_ROOT\platform-tools\adb.exe", "C:\Android\platform-tools\adb.exe")
        foreach ($c in $candidates) { if (Test-Path $c) { $AdbPath = $c; break } }
        if (-not $AdbPath) { $AdbPath = (Get-Command "adb" -ErrorAction SilentlyContinue).Source }
    }
    if ($AdbPath -and (Test-Path $AdbPath)) {
        Info "Using adb: $AdbPath"
        $result = & $AdbPath install -r $apkPath 2>&1
        if ($result -match "Success") { Write-Host "   $result" -ForegroundColor $cOk }
        else { Write-Host "   $result" -ForegroundColor $cWarn }
    } else {
        Write-Host "   adb not found, install APK manually" -ForegroundColor $cWarn
    }
}
