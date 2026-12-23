#Requires -Version 5.1
<#
  注册 墨池 Inkwell 本地服务的登录自启动（当前用户，无需管理员权限）。
  优先注册「登录时」计划任务；权限不足时回退到启动文件夹快捷方式。
  用法：powershell -ExecutionPolicy Bypass -File scripts\install-autostart.ps1
#>
$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$launcher = Join-Path $PSScriptRoot 'start-server.ps1'
$taskName = '墨池 Inkwell 本地服务'
$powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$arguments = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$launcher`""

try {
    $action = New-ScheduledTaskAction -Execute $powershell -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
        -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero)
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings `
        -Description '墨池 Inkwell 本地服务：登录后自动启动 http://127.0.0.1:3000' -Force | Out-Null
    Write-Host "OK 计划任务已注册：$taskName"
    exit 0
} catch {
    Write-Host "计划任务注册失败（$($_.Exception.Message)），回退到启动文件夹快捷方式..."
}

$startup = [Environment]::GetFolderPath('Startup')
$shortcutPath = Join-Path $startup '墨池 Inkwell 本地服务.lnk'
$shell = New-Object -ComObject WScript.Shell
$lnk = $shell.CreateShortcut($shortcutPath)
$lnk.TargetPath = $powershell
$lnk.Arguments = $arguments
$lnk.WorkingDirectory = $projectRoot
$lnk.WindowStyle = 7
$lnk.Description = '墨池 Inkwell 本地服务：登录后自动启动 http://127.0.0.1:3000'
$lnk.Save()
Write-Host "OK 启动文件夹快捷方式已创建：$shortcutPath"
