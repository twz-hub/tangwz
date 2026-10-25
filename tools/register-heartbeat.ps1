# Register a per-user scheduled task that runs heartbeat.ps1 every 2 minutes.
# The task launches a VBS wrapper via wscript.exe so NO console window flashes.
# Usage: powershell -File register-heartbeat.ps1 -Token <device-token> [-TaskName 'Tangwz Heartbeat']
param(
  [Parameter(Mandatory = $true)]
  [string]$Token,
  [string]$TaskName = "Tangwz Heartbeat",
  [string]$ScriptDir = ""
)

# $PSScriptRoot can be empty in some hosts - fall back to this file's own path
if (-not $ScriptDir) { $ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path }
$script = Join-Path $ScriptDir "heartbeat.ps1"

# wscript wrapper: running powershell.exe directly from Task Scheduler flashes a
# console window every run; wscript (GUI subsystem) stays fully hidden.
$cmd = "powershell -NoProfile -ExecutionPolicy Bypass -File `"$script`" -Token $Token"
$vbs = Join-Path $ScriptDir "heartbeat-hidden.vbs"
$vbsLine = 'CreateObject("WScript.Shell").Run "' + ($cmd -replace '"', '""') + '", 0, False'
# write as UTF-16 so non-ASCII install paths survive
[System.IO.File]::WriteAllText($vbs, $vbsLine, [System.Text.Encoding]::Unicode)

$action = New-ScheduledTaskAction -Execute "wscript.exe" -Argument "`"$vbs`""
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddSeconds(30) `
  -RepetitionInterval (New-TimeSpan -Minutes 2) `
  -RepetitionDuration (New-TimeSpan -Days 3650)

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Force | Out-Null
Write-Host "OK: task '$TaskName' registered, heartbeat every 2 minutes, fully hidden."
Write-Host "Remove with: Unregister-ScheduledTask -TaskName '$TaskName' -Confirm:`$false"
