$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$taskFlutter = Join-Path $PSScriptRoot '../tools/flutter/bin/flutter.bat'
if (!(Test-Path -LiteralPath $taskFlutter)) { $taskFlutter = (Get-Command flutter -ErrorAction Stop).Source }
# Generate the standard Flutter Android runner without overwriting the app source.
$taskTemplate = Join-Path $PSScriptRoot '.runner-template'
if (!(Test-Path -LiteralPath (Join-Path $PSScriptRoot 'android'))) {
  & $taskFlutter create --platforms=android --org pk.memoraid --project-name memoraid_mobile --no-pub $taskTemplate
  if ($LASTEXITCODE -ne 0) { throw 'Flutter project creation failed.' }
  Copy-Item -LiteralPath (Join-Path $taskTemplate 'android') -Destination $PSScriptRoot -Recurse
  Copy-Item -LiteralPath (Join-Path $taskTemplate '.metadata') -Destination $PSScriptRoot
}
$taskManifest = Join-Path $PSScriptRoot 'android/app/src/main/AndroidManifest.xml'
$taskContent = Get-Content -LiteralPath $taskManifest -Raw
if (!$taskContent.Contains('ACCESS_FINE_LOCATION')) {
  $taskContent = $taskContent.Replace('<application', '<uses-permission android:name="android.permission.INTERNET" /><uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" /><uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" /><application')
}
$taskContent = $taskContent.Replace('android:label="memoraid_mobile"','android:label="Memoraid"')
if (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'android/app/src/main/res/drawable/ic_memoraid.xml')) {
  $taskContent = $taskContent.Replace('android:icon="@mipmap/ic_launcher"','android:icon="@drawable/ic_memoraid"')
}
[IO.File]::WriteAllText($taskManifest, $taskContent)
$taskDebug = Join-Path $PSScriptRoot 'android/app/src/debug/AndroidManifest.xml'
[IO.File]::WriteAllText($taskDebug, '<manifest xmlns:android="http://schemas.android.com/apk/res/android"><uses-permission android:name="android.permission.INTERNET"/><application android:usesCleartextTraffic="true"/></manifest>')
$taskGradle = Join-Path $PSScriptRoot 'android/app/build.gradle.kts'
if (Test-Path -LiteralPath $taskGradle) {
  $taskBuild = (Get-Content -LiteralPath $taskGradle -Raw).Replace('minSdk = flutter.minSdkVersion','minSdk = 24').Replace('compileSdk = flutter.compileSdkVersion','compileSdk = 36')
  [IO.File]::WriteAllText($taskGradle, $taskBuild)
}
& $taskFlutter pub get
if ($LASTEXITCODE -ne 0) { throw 'Flutter dependency installation failed.' }
Write-Host 'Android source ready. Run flutter run --dart-define=MEMORAID_URL=http://10.0.2.2:3000 for the emulator.'
