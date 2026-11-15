param([string]$BackupDirectory)
$ErrorActionPreference = 'Stop'
$repo = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$defaultBackupDirectory = Join-Path $repo '..\backups\tangwz'
if ([string]::IsNullOrWhiteSpace($BackupDirectory)) { $BackupDirectory = $defaultBackupDirectory }
$backupDir = [System.IO.Path]::GetFullPath($BackupDirectory)
New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
$node = (Get-Command node.exe -ErrorAction Stop).Source
$script = Join-Path $repo 'scripts\db-backup.mjs'
$process = Start-Process -FilePath $node -ArgumentList @('"' + $script + '"', '--due') -WorkingDirectory $repo -WindowStyle Hidden -PassThru -Wait -RedirectStandardOutput (Join-Path $backupDir 'last-run.json') -RedirectStandardError (Join-Path $backupDir 'last-run-error.log')
exit $process.ExitCode
