$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$taskNode = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
if (!$taskNode) { $taskNode = Join-Path $PSScriptRoot 'tools/node-v22.14.0-win-x64/node.exe' }
$taskRunning = $false
try { $taskPage = Invoke-WebRequest -Uri 'http://localhost:3010' -UseBasicParsing -TimeoutSec 2; $taskRunning = $taskPage.Content.Contains('Connect your personal Hotmail') } catch { }
if (!$taskRunning) {
  $taskLogs = Join-Path $PSScriptRoot '.cache/email-setup'
  New-Item -ItemType Directory -Path $taskLogs -Force | Out-Null
  Start-Process -FilePath $taskNode -ArgumentList 'setup-microsoft-mail.mjs' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $taskLogs 'setup.log') -RedirectStandardError (Join-Path $taskLogs 'setup-error.log') | Out-Null
  for ($taskAttempt = 0; $taskAttempt -lt 30; $taskAttempt++) {
    try { $taskPage = Invoke-WebRequest -Uri 'http://localhost:3010' -UseBasicParsing -TimeoutSec 1; if ($taskPage.StatusCode -eq 200) { break } } catch { Start-Sleep -Milliseconds 200 }
  }
}
Start-Process -FilePath 'http://localhost:3010'
