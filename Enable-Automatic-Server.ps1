$ErrorActionPreference = 'Stop'
$taskNode = Join-Path $PSScriptRoot 'tools/node-v22.14.0-win-x64/node.exe'
if (!(Test-Path -LiteralPath $taskNode)) { $taskNode = (Get-Command node -ErrorAction Stop).Source }
if (!(Test-Path -LiteralPath (Join-Path $PSScriptRoot 'node_modules/nodemailer/package.json'))) {
  & (Join-Path (Split-Path $taskNode) 'npm.cmd') ci --omit=dev --prefix $PSScriptRoot
  if ($LASTEXITCODE -ne 0) { throw 'Email dependency installation failed.' }
}
$taskScript = Join-Path $PSScriptRoot 'Run-Memoraid-Background.ps1'
$taskStartup = [Environment]::GetFolderPath('Startup')
$taskShell = New-Object -ComObject WScript.Shell
$taskShortcut = $taskShell.CreateShortcut((Join-Path $taskStartup 'Memoraid Server.lnk'))
$taskShortcut.TargetPath = Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'
$taskShortcut.Arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $taskScript + '"'
$taskShortcut.WorkingDirectory = $PSScriptRoot
$taskShortcut.WindowStyle = 7
$taskShortcut.Save()
Start-Process -FilePath $taskShortcut.TargetPath -ArgumentList $taskShortcut.Arguments -WindowStyle Hidden
Write-Host 'Memoraid starts in the background now and automatically when you sign into Windows.'
Write-Host 'Keep the PC awake and connected to Wi-Fi. Logs: data/server-logs.'
