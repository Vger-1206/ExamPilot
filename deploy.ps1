# deploy.ps1 - 打包便携版分发目录
# 用法: powershell -ExecutionPolicy Bypass -File deploy.ps1

$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$deployDir = "$projectRoot\deploy"
$cOk = "Green"; $cDim = "DarkGray"; $cTime = "Magenta"

Write-Host "`n=== ExamPilot 便携版打包 ===`n" -ForegroundColor "White"

# 1. 确保便携版 exe 存在
$exeSource = "$projectRoot\src-tauri\target\release\exam-planner.exe"
if (-not (Test-Path $exeSource)) {
    Write-Host "[ERROR] 未找到编译产物，请先运行: npx tauri build --no-bundle" -ForegroundColor "Red"
    exit 1
}
$exeSize = (Get-Item $exeSource).Length / 1MB
Write-Host "[1/3] 便携版 exe: $([math]::Round($exeSize, 1)) MB" -ForegroundColor $cDim

# 2. 创建部署目录
if (Test-Path $deployDir) { Remove-Item -Path "$deployDir\*" -Recurse -Force }
New-Item -ItemType Directory -Path $deployDir -Force | Out-Null

# 3. 复制文件
Copy-Item $exeSource "$deployDir\ExamPilot-Portable.exe" -Force
Copy-Item "$projectRoot\ExamPilot-Launcher.bat" "$deployDir\" -Force
Write-Host "[2/3] 已复制主程序和启动器" -ForegroundColor $cDim

# 4. 下载 WebView2 安装程序
$wv2Path = "$deployDir\WebView2Setup.exe"
if (-not (Test-Path $wv2Path)) {
    Write-Host "[3/3] 下载 WebView2 安装程序..." -ForegroundColor $cDim
    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        Invoke-WebRequest -Uri "https://go.microsoft.com/fwlink/p/?LinkId=2124703" -OutFile $wv2Path -UseBasicParsing
        $wv2Size = (Get-Item $wv2Path).Length / 1KB
        Write-Host "   WebView2Setup.exe: $([math]::Round($wv2Size, 0)) KB" -ForegroundColor $cDim
    } catch {
        Write-Host "   下载失败，不影响运行（首次启动时会自动下载）" -ForegroundColor "Yellow"
    }
}

# 5. 计算总大小
$totalSize = (Get-ChildItem $deployDir -Recurse | Measure-Object -Property Length -Sum).Sum / 1MB
Write-Host "`n" + ("=" * 50) -ForegroundColor $cDim
Write-Host "打包完成！" -ForegroundColor $cOk -NoNewline
Write-Host "  总大小: $([math]::Round($totalSize, 1)) MB" -ForegroundColor $cTime
Write-Host "`n部署目录: $deployDir" -ForegroundColor $cDim
Write-Host "使用方法: 将 deploy 目录下的所有文件发给用户" -ForegroundColor $cDim
Write-Host "  用户只需双击 ExamPilot-Launcher.bat" -ForegroundColor $cDim
