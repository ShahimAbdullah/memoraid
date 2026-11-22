$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$taskNode = Join-Path $PSScriptRoot 'tools/node-v22.14.0-win-x64/node.exe'
if (!(Test-Path -LiteralPath $taskNode)) { $taskNode = (Get-Command node -ErrorAction Stop).Source }
$taskNodeDirectory = Split-Path -Parent $taskNode
$env:Path = $taskNodeDirectory + ';' + $env:Path
if (!(Test-Path -LiteralPath (Join-Path $PSScriptRoot 'node_modules/jsdom'))) {
  & (Join-Path $taskNodeDirectory 'npm.cmd') ci
  if ($LASTEXITCODE -ne 0) { throw 'Test dependency installation failed.' }
}
& $taskNode --check server.mjs
if ($LASTEXITCODE -ne 0) { throw 'Server syntax check failed.' }
& $taskNode --check public/app.js
if ($LASTEXITCODE -ne 0) { throw 'Client syntax check failed.' }
& $taskNode --test tests/api.test.mjs tests/scoring.test.mjs tests/ui.test.mjs tests/password-reset.test.mjs
if ($LASTEXITCODE -ne 0) { throw 'Tests failed.' }
