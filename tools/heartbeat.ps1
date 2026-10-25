# Device heartbeat: read local battery and POST to srv.tangwz.cn
# Usage: powershell -File heartbeat.ps1 -Token <device-token>
# Register as scheduled task (every 2 min, PC online threshold 3 min) - see README
param(
  [Parameter(Mandatory = $true)]
  [string]$Token,
  [string]$Api = "https://srv.tangwz.cn"
)

$bat = Get-CimInstance -ClassName Win32_Battery -ErrorAction SilentlyContinue
$battery = if ($bat) { [int]$bat.EstimatedChargeRemaining } else { $null }
# BatteryStatus 2 = on AC power (charging)
$charging = if ($bat) { ($bat.BatteryStatus -eq 2) } else { $null }

$body = @{ battery = $battery; charging = $charging } | ConvertTo-Json -Compress
try {
  Invoke-RestMethod -Method Post -Uri "$Api/api/heartbeat" `
    -Headers @{ Authorization = "Bearer $Token" } `
    -ContentType "application/json" -Body $body -TimeoutSec 15 | Out-Null
} catch {
  # silent exit: next scheduled run retries, no popup
  exit 0
}
