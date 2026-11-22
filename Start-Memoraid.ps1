$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$taskNode = Join-Path $PSScriptRoot 'tools/node-v22.14.0-win-x64/node.exe'
if (!(Test-Path -LiteralPath $taskNode)) {
  $taskNode = (Get-Command node -ErrorAction SilentlyContinue).Source
}
if (!$taskNode) { throw 'Install Node.js 22.13 or newer, then run this script again.' }
if (!(Test-Path -LiteralPath (Join-Path $PSScriptRoot 'node_modules/nodemailer/package.json'))) {
  $taskNpm = Join-Path (Split-Path $taskNode) 'npm.cmd'
  & $taskNpm ci --omit=dev
  if ($LASTEXITCODE -ne 0) { throw 'Could not install the email dependency.' }
}
Write-Host 'Open http://localhost:3000 in your browser. Press Ctrl+C to stop.'
& $taskNode server.mjs
