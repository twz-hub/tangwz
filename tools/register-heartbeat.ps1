# Register a per-user scheduled task that runs heartbeat.ps1 every 2 minutes.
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

# Prefer PowerShell 7 (pwsh) when available
$shell = (Get-Command pwsh.exe -ErrorAction SilentlyContinue).Source
if (-not $shell) { $shell = "powershell.exe" }

$action = New-ScheduledTaskAction -Execute $shell `
  -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$script`" -Token $Token"
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) `
  -RepetitionInterval (New-TimeSpan -Minutes 2) `
  -RepetitionDuration (New-TimeSpan -Days 3650)

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Force | Out-Null
Write-Host "OK: task '$TaskName' registered ($shell), heartbeat every 2 minutes."
Write-Host "Remove with: Unregister-ScheduledTask -TaskName '$TaskName' -Confirm:`$false"
