#Requires -Version 5.1
<#
  墨池 Inkwell 本地服务启动器（无窗口）
  由「登录时」计划任务 / 启动文件夹快捷方式调用：
  - 127.0.0.1:3000 已在监听则直接退出（避免与手动启动的 dev/prod 服务冲突）
  - 否则在后台隐藏窗口启动 `next start -p 3000 -H 127.0.0.1`
  - 日志写入 data\logs\server.out.log / server.err.log / launcher.log
#>
$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $projectRoot 'data\logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$launcherLog = Join-Path $logDir 'launcher.log'

function Write-LauncherLog {
    param([string]$Message)
    Add-Content -Path $launcherLog -Value ("[{0}] {1}" -f (Get-Date -Format 's'), $Message) -Encoding UTF8
}

function Test-PortListening {
    param([int]$Port)
    $client = $null
    try {
        $client = New-Object System.Net.Sockets.TcpClient
        $iar = $client.BeginConnect('127.0.0.1', $Port, $null, $null)
        if (-not $iar.AsyncWaitHandle.WaitOne(400)) { return $false }
        $client.EndConnect($iar)
        return $true
    } catch {
        return $false
    } finally {
        if ($client) { $client.Close() }
    }
}

if (Test-PortListening -Port 3000) {
    Write-LauncherLog 'port 3000 already listening, skip'
    exit 0
}

$node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
if (-not $node) { $node = 'C:\Program Files\nodejs\node.exe' }
if (-not (Test-Path $node)) {
    Write-LauncherLog "node.exe not found: $node"
    exit 1
}

$nextBin = Join-Path $projectRoot 'node_modules\next\dist\bin\next'
if (-not (Test-Path $nextBin)) {
    Write-LauncherLog "next not installed/build missing: $nextBin"
    exit 1
}

$outLog = Join-Path $logDir 'server.out.log'
$errLog = Join-Path $logDir 'server.err.log'
$nodeArgs = @($nextBin, 'start', '-p', '3000', '-H', '127.0.0.1')

try {
    $proc = Start-Process -FilePath $node -ArgumentList $nodeArgs -WorkingDirectory $projectRoot `
        -WindowStyle Hidden -RedirectStandardOutput $outLog -RedirectStandardError $errLog -PassThru
    Write-LauncherLog "started next start pid=$($proc.Id)"
} catch {
    Write-LauncherLog "failed to start: $($_.Exception.Message)"
    exit 1
}
