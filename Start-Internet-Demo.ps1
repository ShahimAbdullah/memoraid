param([switch]$EnableStartup)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$taskData = Join-Path $PSScriptRoot 'data'
New-Item -ItemType Directory -Path $taskData -Force | Out-Null
$taskSsh = (Get-Command ssh.exe -ErrorAction Stop).Source
$taskNode = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
if (!$taskNode) { $taskNode = Join-Path $PSScriptRoot 'tools/node-v22.14.0-win-x64/node.exe' }
$taskPidFile = Join-Path $taskData 'demo-tunnel.pid'
$taskUrlFile = Join-Path $taskData 'DEMO-URL.txt'
$taskOutput = Join-Path $taskData 'pinggy-current.log'
$taskError = Join-Path $taskData 'pinggy-current-error.log'
$taskProcess = $null
$taskPublicUrl = $null
function Test-MemoraidUrl([string]$taskUrl) {
  try { $taskHealth = Invoke-RestMethod -Uri ($taskUrl.TrimEnd('/') + '/api/health') -UserAgent 'Memoraid-Health-Check/1.0' -TimeoutSec 8; return ($taskHealth.ok -and $taskHealth.storage -eq 'sqlite') } catch { return $false }
}
function Start-MemoraidServer {
  # Start the server in its own hidden console. Start-Process -RedirectStandardOutput would attach node.exe to this
  # launcher's console, so closing the launcher window (for example a Windows Terminal tab) would stop the server.
  $taskLogs = Join-Path $taskData 'server-logs'; New-Item -ItemType Directory -Path $taskLogs -Force | Out-Null
  $taskCommand = '"' + $taskNode + '" server.mjs > "' + (Join-Path $taskLogs 'internet-demo-server.log') + '" 2> "' + (Join-Path $taskLogs 'internet-demo-error.log') + '"'
  Start-Process -FilePath $env:ComSpec -ArgumentList ('/d /s /c "' + $taskCommand + '"') -WorkingDirectory $PSScriptRoot -WindowStyle Hidden | Out-Null
}
function Get-MemoraidTunnel([int]$taskId) {
  $taskCandidate = Get-CimInstance Win32_Process -Filter "ProcessId=$taskId" -ErrorAction SilentlyContinue
  if ($taskCandidate -and $taskCandidate.ExecutablePath -eq $taskSsh -and $taskCandidate.CommandLine -like '*free.pinggy.io*' -and $taskCandidate.CommandLine -match '127\.0\.0\.1:3000') { return Get-Process -Id $taskId -ErrorAction SilentlyContinue }
  return $null
}
if (Test-Path -LiteralPath $taskPidFile) {
  $taskOldId = 0
  if ([int]::TryParse(([IO.File]::ReadAllText($taskPidFile)).Trim(), [ref]$taskOldId)) { $taskProcess = Get-MemoraidTunnel $taskOldId }
}
if ($taskProcess -and (Test-Path -LiteralPath $taskUrlFile)) {
  $taskSavedUrl = ([IO.File]::ReadAllText($taskUrlFile)).Trim()
  if ($taskSavedUrl -match '^https://[a-z0-9.-]+\.(pinggy\.net|pinggy\.link|pinggy-free\.link)$' -and (Test-MemoraidUrl $taskSavedUrl)) { $taskPublicUrl = $taskSavedUrl }
}
if (!$taskPublicUrl) {
  if ($taskProcess) { Stop-Process -Id $taskProcess.Id; $taskProcess = $null }
  if (!(Test-MemoraidUrl 'http://127.0.0.1:3000')) {
    Start-MemoraidServer
    for ($taskTry = 0; $taskTry -lt 120; $taskTry++) { if (Test-MemoraidUrl 'http://127.0.0.1:3000') { break }; Start-Sleep -Milliseconds 500 }
    if (!(Test-MemoraidUrl 'http://127.0.0.1:3000')) { throw 'Memoraid did not start within 60 seconds. Check data/server-logs/internet-demo-error.log.' }
  }
  # OpenSSH rejects private keys that other users can read. FAT32/exFAT drives (such as a USB project drive)
  # cannot store file permissions, so keep the key in the user's local profile, which is NTFS.
  $taskKeyDir = Join-Path $env:LOCALAPPDATA 'Memoraid'
  New-Item -ItemType Directory -Path $taskKeyDir -Force | Out-Null
  $taskKey = Join-Path $taskKeyDir 'pinggy-tunnel-ed25519'
  $taskOldKey = Join-Path $taskData 'pinggy-tunnel-ed25519'
  if (!(Test-Path -LiteralPath $taskKey) -and (Test-Path -LiteralPath $taskOldKey)) {
    Copy-Item -LiteralPath $taskOldKey -Destination $taskKey
    if (Test-Path -LiteralPath ($taskOldKey + '.pub')) { Copy-Item -LiteralPath ($taskOldKey + '.pub') -Destination ($taskKey + '.pub') }
  }
  if (!(Test-Path -LiteralPath $taskKey)) {
    $taskKeygen = Start-Process -FilePath (Get-Command ssh-keygen.exe).Source -ArgumentList ('-t ed25519 -N "" -C memoraid-pinggy -f "' + $taskKey + '"') -WindowStyle Hidden -Wait -PassThru -RedirectStandardOutput (Join-Path $taskData 'tunnel-keygen.log') -RedirectStandardError (Join-Path $taskData 'tunnel-keygen-error.log')
    if ($taskKeygen.ExitCode -ne 0) { throw 'Could not generate the project-local tunnel key.' }
  }
  $taskAccount = [Security.Principal.WindowsIdentity]::GetCurrent().Name
  & icacls.exe $taskKey /inheritance:r /grant:r ($taskAccount + ':(R)') | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not protect the tunnel key.' }
  $taskAcl = (& icacls.exe $taskKey) -join "`n"
  if ($taskAcl -match 'No permissions are set') { throw "The tunnel key is on a drive without file permissions (for example FAT32). Move it to an NTFS drive: $taskKey" }
  $taskKnownHosts = (Join-Path $taskData 'pinggy-known-hosts').Replace('\','/')
  $taskArgs = @('-T','-p','443','-i',('"' + $taskKey + '"'),'-o','StrictHostKeyChecking=accept-new','-o',('UserKnownHostsFile="' + $taskKnownHosts + '"'),'-o','BatchMode=yes','-o','PreferredAuthentications=publickey','-o','IdentitiesOnly=yes','-o','ExitOnForwardFailure=yes','-o','ServerAliveInterval=30','-o','ServerAliveCountMax=3','-o','ConnectTimeout=15','-R','0:127.0.0.1:3000','free.pinggy.io')
  $taskProcess = Start-Process -FilePath $taskSsh -ArgumentList $taskArgs -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput $taskOutput -RedirectStandardError $taskError
  [IO.File]::WriteAllText($taskPidFile, [string]$taskProcess.Id)
  for ($taskTry = 0; $taskTry -lt 40; $taskTry++) {
    $taskProcess.Refresh(); if ($taskProcess.HasExited) { throw 'Pinggy stopped before providing an address. Check data/pinggy-current-error.log.' }
    $taskText = (Get-Content -LiteralPath $taskOutput -Raw -ErrorAction SilentlyContinue) + "`n" + (Get-Content -LiteralPath $taskError -Raw -ErrorAction SilentlyContinue)
    $taskMatches = [regex]::Matches($taskText, 'https://[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:pinggy\.link|pinggy\.net|pinggy-free\.link)\b')
    if ($taskMatches.Count -gt 0) {
      $taskUrls = @($taskMatches | ForEach-Object { $_.Value } | Select-Object -Unique)
      $taskPreferred = @($taskUrls | Where-Object { $_ -like '*.pinggy-free.link' }) + @($taskUrls | Where-Object { $_ -notlike '*.pinggy-free.link' })
      foreach ($taskUrl in $taskPreferred) { if (Test-MemoraidUrl $taskUrl) { $taskPublicUrl = $taskUrl; break } }
      if ($taskPublicUrl) { break }
    }
    Start-Sleep -Milliseconds 500
  }
  if (!$taskPublicUrl) { throw 'The new tunnel did not become healthy. Check the Pinggy logs.' }
}
$taskEnvFile = Join-Path $PSScriptRoot '.env'
$taskConfig = if (Test-Path -LiteralPath $taskEnvFile) { [IO.File]::ReadAllText($taskEnvFile) } else { '' }
$taskOldOrigin = [regex]::Match($taskConfig, '(?m)^\s*APP_URL\s*=([^\r\n]*)').Groups[1].Value.Trim().Trim('"').Trim("'")
if ($taskConfig -match '(?m)^\s*APP_URL\s*=') { $taskConfig = [regex]::Replace($taskConfig, '(?m)^\s*APP_URL\s*=[^\r\n]*', "APP_URL=$taskPublicUrl") } else { $taskConfig += "`nAPP_URL=$taskPublicUrl`n" }
[IO.File]::WriteAllText($taskEnvFile,$taskConfig,(New-Object Text.UTF8Encoding($false)))
[IO.File]::WriteAllText($taskUrlFile,$taskPublicUrl)
if ($taskOldOrigin -ne $taskPublicUrl) {
  $taskServerIds = @(Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique)
  $taskServerPidFile = Join-Path $taskData 'server.pid'
  if (Test-Path -LiteralPath $taskServerPidFile) { $taskServerId = 0; if ([int]::TryParse(([IO.File]::ReadAllText($taskServerPidFile)).Trim(),[ref]$taskServerId)) { $taskServerIds += $taskServerId } }
  foreach ($taskServerId in @($taskServerIds | Select-Object -Unique)) {
    $taskServer = Get-CimInstance Win32_Process -Filter "ProcessId=$taskServerId" -ErrorAction SilentlyContinue
    if ($taskServer -and (Split-Path -Leaf $taskServer.ExecutablePath) -eq 'node.exe' -and $taskServer.CommandLine -match '(?:\s|[\/])(?:\.[\/])?server\.mjs"?\s*$') { Stop-Process -Id $taskServerId }
  }
  if ($taskServerIds.Count -eq 0 -and (Test-MemoraidUrl 'http://127.0.0.1:3000')) { throw 'The public URL was saved. Restart the running Memoraid server once so it uses the new email-link address.' }
  if (!(Test-MemoraidUrl 'http://127.0.0.1:3000')) {
    # Wait for the stopped server to release port 3000, then start it and confirm it is healthy.
    for ($taskTry = 0; $taskTry -lt 20 -and (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue); $taskTry++) { Start-Sleep -Milliseconds 250 }
    Start-MemoraidServer
    for ($taskTry = 0; $taskTry -lt 120; $taskTry++) { if (Test-MemoraidUrl 'http://127.0.0.1:3000') { break }; Start-Sleep -Milliseconds 500 }
    if (!(Test-MemoraidUrl 'http://127.0.0.1:3000')) { throw 'Memoraid did not start within 60 seconds. Check data/server-logs/internet-demo-error.log.' }
  }
}
if ($EnableStartup) {
  & (Join-Path $PSScriptRoot 'Enable-Automatic-Server.ps1')
  $taskShell = New-Object -ComObject WScript.Shell
  $taskShortcut = $taskShell.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Startup')) 'Memoraid Internet Demo.lnk'))
  $taskShortcut.TargetPath = Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'
  $taskShortcut.Arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + (Join-Path $PSScriptRoot 'Start-Internet-Demo.ps1') + '"'
  $taskShortcut.WorkingDirectory = $PSScriptRoot; $taskShortcut.WindowStyle = 7; $taskShortcut.Save()
}
Write-Host "Internet demo address: $taskPublicUrl"
Write-Host 'Open this address on your phone. Keep the PC awake and online.'
Write-Host 'Free Pinggy tunnels expire after 60 minutes. Run this launcher again for a new address.'
Write-Host 'Request fresh verification or password-reset emails after the address changes.'
