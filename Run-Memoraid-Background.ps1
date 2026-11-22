$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$taskMutex = New-Object Threading.Mutex($false, 'Local\MemoraidBackgroundServer')
if (!$taskMutex.WaitOne(0)) { exit 0 }
try {
  $taskNode = Join-Path $PSScriptRoot 'tools/node-v22.14.0-win-x64/node.exe'
  if (!(Test-Path -LiteralPath $taskNode)) { $taskNode = (Get-Command node -ErrorAction Stop).Source }
  $taskLogs = Join-Path $PSScriptRoot 'data/server-logs'
  New-Item -ItemType Directory -Path $taskLogs -Force | Out-Null
  $env:HOST = '0.0.0.0'
  while ($true) {
    try {
      $taskHealth = Invoke-RestMethod -Uri 'http://127.0.0.1:3000/api/health' -TimeoutSec 3
      if ($taskHealth.ok -and $taskHealth.storage -eq 'sqlite') { Start-Sleep -Seconds 10; continue }
    } catch { }
    # A server already listening on this port is left in place.
    $taskListener = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue
    if ($taskListener) { Start-Sleep -Seconds 10; continue }
    $taskChild = Start-Process -FilePath $taskNode -ArgumentList 'server.mjs' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $taskLogs 'server.log') -RedirectStandardError (Join-Path $taskLogs 'server-error.log')
    $taskChild.WaitForExit()
    Start-Sleep -Seconds 10
  }
} finally { $taskMutex.ReleaseMutex(); $taskMutex.Dispose() }
