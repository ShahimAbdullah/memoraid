$ErrorActionPreference = 'Stop'
$taskStartup = [Environment]::GetFolderPath('Startup')
$taskShortcut = Join-Path $taskStartup 'Memoraid Internet Demo.lnk'
if (Test-Path -LiteralPath $taskShortcut) { Move-Item -LiteralPath $taskShortcut -Destination (Join-Path $taskStartup 'Memoraid Internet Demo.lnk.disabled') -Force }
$taskPidFile = Join-Path $PSScriptRoot 'data/demo-tunnel.pid'
if (Test-Path -LiteralPath $taskPidFile) {
  $taskId = 0
  if ([int]::TryParse(([IO.File]::ReadAllText($taskPidFile)).Trim(),[ref]$taskId)) {
    $taskProcess = Get-CimInstance Win32_Process -Filter "ProcessId=$taskId" -ErrorAction SilentlyContinue
    $taskSsh = (Get-Command ssh.exe -ErrorAction Stop).Source
    if ($taskProcess -and $taskProcess.ExecutablePath -eq $taskSsh -and $taskProcess.CommandLine -like '*free.pinggy.io*' -and $taskProcess.CommandLine -match '127\.0\.0\.1:3000') { Stop-Process -Id $taskId }
  }
  Remove-Item -LiteralPath $taskPidFile
}
Write-Host 'Internet demo stopped. The local app remains available at http://localhost:3000.'
