param(
    [switch]$Install,
    [switch]$Release,
    [string]$AdbPath = "",
    [string]$Keystore = "",
    [string]$KeystorePass = "android",
    [string]$KeyAlias = "androiddebugkey"
)

$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path

# Console colors
$cStep = "Cyan"; $cOk = "Green"; $cWarn = "Yellow"; $cErr = "Red"; $cDim = "DarkGray"; $cTime = "Magenta"

function Step($num, $msg) {
    if ($num) {
        $totalSteps = if ($Release) { 5 } else { 4 }
        Write-Host "`n[$num/$totalSteps] " -ForegroundColor $cStep -NoNewline
    }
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
Step 1 "Build Rust library (aarch64, $($(if ($Release) { 'release' } else { 'debug' })))"

$stepStart = Get-Date
$rustTarget = "aarch64-linux-android"
$profileDir = if ($Release) { "release" } else { "debug" }
$tauriProfileArg = if ($Release) { "" } else { "--debug" }
$srcLib = "$projectRoot\src-tauri\target\$rustTarget\$profileDir\libexam_planner_lib.so"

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
    # Tauri CLI will fail at symlink on Windows, but .so is already compiled.
    # NOTE: Use `cmd /c` to run npx so that stderr output (Info/Warn from Tauri CLI)
    # is NOT treated as a PowerShell native-command error, which under
    # $ErrorActionPreference="Stop" would abort the whole script prematurely.
    Push-Location "$projectRoot"
    $tauriOutput = cmd /c "npx tauri android build $tauriProfileArg 2>&1"
    $tauriExitCode = $LASTEXITCODE
    Pop-Location

    # Show build output
    $tauriOutput | ForEach-Object {
        $line = $_.ToString()
        if ($line -match "Compiling|Finished|warning|error|Error") { Write-Host "   $line" -ForegroundColor $cDim }
    }

    if ($tauriExitCode -ne 0) {
        Info "Tauri CLI exited with code $tauriExitCode (symlink step is expected to fail on Windows)."
        Info "Verifying the compiled .so library actually exists..."
    }

    # Critical check: the .so must exist regardless of symlink failure.
    # If it doesn't, the Rust cross-compile itself failed — abort instead of
    # continuing to a broken APK.
    if (-not (Test-Path $srcLib)) {
        Write-Host "[ERROR] libexam_planner_lib.so was not produced." -ForegroundColor $cErr
        Write-Host "   The Rust cross-compile failed. Check that the target is installed:" -ForegroundColor $cErr
        Write-Host "     rustup target add aarch64-linux-android" -ForegroundColor $cErr
        Write-Host "   and that the Android NDK is available (ANDROID_NDK_HOME or Tauri detected NDK)." -ForegroundColor $cErr
        exit 1
    }
    Info "Rust library compiled: $srcLib"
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
Step 4 "Gradle build APK (arm64-v8a, $($(if ($Release) { 'release' } else { 'debug' })))"

$stepStart = Get-Date
$androidDir = "$projectRoot\src-tauri\gen\android"
Push-Location $androidDir

$gradleBuildType = if ($Release) { "Release" } else { "Debug" }
$gradleArgs = @(
    "assembleArm64$gradleBuildType",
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

# ---- Output APK paths ----
$apkBuildTypeDir = if ($Release) { "release" } else { "debug" }
$apkOutDir = "$androidDir\app\build\outputs\apk\arm64\$apkBuildTypeDir"
if ($Release) {
    # Gradle produces an unsigned APK; we sign it into app-arm64-release.apk
    $unsignedApk = "$apkOutDir\app-arm64-release-unsigned.apk"
    $apkPath = "$apkOutDir\app-arm64-release.apk"
} else {
    $apkPath = "$apkOutDir\app-arm64-debug.apk"
}

# ---- Step 5 (release only): Sign APK ----
if ($Release) {
    Step 5 "Sign APK (apksigner)"

    $stepStart = Get-Date

    # Determine keystore: explicit param, or fall back to the debug keystore
    if (-not $Keystore) {
        $keystoreCandidates = @(
            "$env:USERPROFILE\.android\debug.keystore",
            "$HOME\.android\debug.keystore",
            "C:\Users\Admin\.android\debug.keystore"
        )
        foreach ($c in $keystoreCandidates) {
            if ($c -and (Test-Path $c)) { $Keystore = $c; break }
        }
    }
    if (-not $Keystore -or -not (Test-Path $Keystore)) {
        Write-Host "[ERROR] No keystore found. Pass -Keystore <path> to sign the release APK." -ForegroundColor $cErr
        Write-Host "   Or ensure the Android debug keystore exists at ~/.android/debug.keystore" -ForegroundColor $cErr
        exit 1
    }

    $apksigner = Get-ChildItem "C:\Android\build-tools\*\apksigner.bat" -ErrorAction SilentlyContinue |
        Sort-Object { [version]($_.FullName -replace '.*build-tools\\', '' -replace '\\.*', '') } |
        Select-Object -Last 1

    if (-not $apksigner) {
        Write-Host "[ERROR] apksigner.bat not found under C:\Android\build-tools" -ForegroundColor $cErr
        exit 1
    }
    Info "Keystore: $Keystore"
    Info "apksigner: $($apksigner.FullName)"

    if (-not (Test-Path $unsignedApk)) {
        Write-Host "[ERROR] Unsigned APK not found: $unsignedApk" -ForegroundColor $cErr
        Write-Host "   Gradle did not produce the release APK. Check the build above." -ForegroundColor $cErr
        exit 1
    }

    # Sign in-place (apksigner supports output to same file after v2/v3 signature scheme)
    & $apksigner.FullName sign `
        --ks $Keystore `
        --ks-pass "pass:$KeystorePass" `
        --key-pass "pass:$KeystorePass" `
        --ks-key-alias $KeyAlias `
        --out $apkPath `
        $unsignedApk 2>&1 | ForEach-Object { Write-Host "   $_" -ForegroundColor $cDim }

    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $apkPath)) {
        Write-Host "[ERROR] APK signing failed." -ForegroundColor $cErr
        exit 1
    }

    # Verify signature
    $verifyOut = & $apksigner.FullName verify --print-certs $apkPath 2>&1
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[ERROR] Signed APK verification failed." -ForegroundColor $cErr
        exit 1
    }
    Info "Signed and verified: $apkPath"

    Write-Host "   elapsed: " -NoNewline -ForegroundColor $cDim
    Write-Host ("{0:N1}s" -f ((Get-Date) - $stepStart).TotalSeconds) -ForegroundColor $cTime
}

# ---- Summary ----
$totalElapsed = (Get-Date) - $totalStart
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
