#Requires -Version 5.1
<#
  移除 墨池 Inkwell 本地服务的登录自启动（计划任务 + 启动文件夹快捷方式）。
  用法：powershell -ExecutionPolicy Bypass -File scripts\uninstall-autostart.ps1
#>
$ErrorActionPreference = 'SilentlyContinue'

$taskName = '墨池 Inkwell 本地服务'
Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
if ($?) { Write-Host "OK 已移除计划任务：$taskName" }

$shortcutPath = Join-Path ([Environment]::GetFolderPath('Startup')) '墨池 Inkwell 本地服务.lnk'
if (Test-Path $shortcutPath) {
    Remove-Item -Path $shortcutPath -Force
    Write-Host "OK 已移除启动文件夹快捷方式：$shortcutPath"
}
