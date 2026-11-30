# Builds a small release APK for 64-bit phones by default. -DebugBuild makes the large development APK instead.
param([string]$ServerUrl = 'http://10.0.2.2:3000', [switch]$DebugBuild)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$taskRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$env:PUB_CACHE = Join-Path $taskRoot '.cache/pub'
$env:GRADLE_USER_HOME = Join-Path $taskRoot 'tools/gradle-home'
$env:TEMP = Join-Path $taskRoot 'tools/build-temp'
$env:TMP = $env:TEMP
New-Item -ItemType Directory -Force -Path $env:TEMP | Out-Null
$env:GIT_CONFIG_COUNT = '1'
$env:GIT_CONFIG_KEY_0 = 'safe.directory'
$env:GIT_CONFIG_VALUE_0 = Join-Path $taskRoot 'tools/flutter'
$taskFlutter = Join-Path $taskRoot 'tools/flutter/bin/flutter.bat'
if (!(Test-Path -LiteralPath $taskFlutter)) { $taskFlutter = (Get-Command flutter -ErrorAction Stop).Source }
& $taskFlutter pub get
if ($LASTEXITCODE -ne 0) { throw 'Flutter dependency installation failed.' }
if (Test-Path -LiteralPath (Join-Path $taskRoot 'tools/jdk17')) {
  $taskJdk = Get-ChildItem -LiteralPath (Join-Path $taskRoot 'tools/jdk17') -Directory | Select-Object -First 1
  if ($taskJdk) { $env:JAVA_HOME = $taskJdk.FullName }
}
if (Test-Path -LiteralPath (Join-Path $taskRoot 'tools/android-sdk/platforms/android-36/android.jar')) {
  $taskSdk = (Join-Path $taskRoot 'tools/android-sdk').Replace('\','/')
  $env:ANDROID_HOME = $taskSdk
  $env:ANDROID_SDK_ROOT = $taskSdk
  $taskFlutterSdk = [IO.Path]::GetFullPath((Join-Path (Split-Path $taskFlutter) '..')).Replace('\','/')
  $taskVersionMatch = [regex]::Match([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'pubspec.yaml')), '(?m)^version:\s*([^\s+]+)\+(\d+)')
  if (!$taskVersionMatch.Success) { throw 'Expected a version and build number in pubspec.yaml.' }
  [IO.File]::WriteAllText((Join-Path $PSScriptRoot 'android/local.properties'), "sdk.dir=$taskSdk`nflutter.sdk=$taskFlutterSdk`nflutter.versionName=$($taskVersionMatch.Groups[1].Value)`nflutter.versionCode=$($taskVersionMatch.Groups[2].Value)`n")
}
# Keep the distribution and dependency cache on the project drive.
$taskGradle = Join-Path $taskRoot 'tools/gradle-9.3.1/bin/gradle.bat'
if (!(Test-Path -LiteralPath $taskGradle)) { $taskGradle = $null }
if ($taskGradle) {
  $env:GRADLE_USER_HOME = Join-Path $taskRoot 'tools/gradle-home'
  $taskTemp = Join-Path $taskRoot 'tools/build-temp'
  New-Item -ItemType Directory -Force -Path $taskTemp | Out-Null
  $env:TEMP = $taskTemp
  $env:TMP = $taskTemp
  $env:DEBUG = ''
  $taskDefines = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("MEMORAID_URL=$ServerUrl"))
  Push-Location (Join-Path $PSScriptRoot 'android')
  try {
    $ErrorActionPreference = 'Continue'
    & $taskGradle --stop
    $taskJvm = "-Dorg.gradle.jvmargs=-Xmx3G -XX:MaxMetaspaceSize=1G -Djava.io.tmpdir=$($taskTemp.Replace('\','/'))"
    if ($DebugBuild) {
      & $taskGradle :app:assembleDebug --no-daemon '-Ptarget-platform=android-arm,android-arm64' '-Ptarget=lib/main.dart' '-Pmemoraid.precompiledDebug=true' "-Pdart-defines=$taskDefines" $taskJvm
    } else {
      # The NDK strips Flutter's debug symbols. Use the one in the project SDK, else the usual Android Studio one.
      $taskNdk = @((Join-Path $taskRoot 'tools/android-sdk/ndk'), (Join-Path $env:LOCALAPPDATA 'Android/Sdk/ndk')) |
        Where-Object { Test-Path -LiteralPath $_ } | ForEach-Object { Get-ChildItem -LiteralPath $_ -Directory } |
        Sort-Object Name -Descending | Select-Object -First 1
      if (!$taskNdk) { throw 'A release APK needs the Android NDK. Install it from Android Studio (SDK Manager > SDK Tools > NDK), or use -DebugBuild.' }
      & $taskGradle :app:assembleRelease --no-daemon '-Ptarget-platform=android-arm64' '-Ptarget=lib/main.dart' '-Pmemoraid.precompiledRelease=true' "-Pmemoraid.ndkPath=$($taskNdk.FullName.Replace('\','/'))" "-Pdart-defines=$taskDefines" $taskJvm
    }
    $ErrorActionPreference = 'Stop'
    if ($LASTEXITCODE -ne 0) { throw 'Android packaging failed.' }
  } finally { $ErrorActionPreference = 'Stop'; Pop-Location }
} else {
  if ($DebugBuild) { & $taskFlutter build apk --debug --target-platform android-arm,android-arm64 "--dart-define=MEMORAID_URL=$ServerUrl" }
  else { & $taskFlutter build apk --release --target-platform android-arm64 "--dart-define=MEMORAID_URL=$ServerUrl" }
  if ($LASTEXITCODE -ne 0) { throw 'Android packaging failed.' }
}
$taskKind = if ($DebugBuild) { 'debug' } else { 'release' }
$taskApk = Join-Path $PSScriptRoot "build/app/outputs/apk/$taskKind/app-$taskKind.apk"
if (!(Test-Path -LiteralPath $taskApk)) { $taskApk = Join-Path $PSScriptRoot "build/app/outputs/flutter-apk/app-$taskKind.apk" }
Copy-Item -LiteralPath $taskApk -Destination (Join-Path $taskRoot 'Memoraid.apk') -Force
Write-Host "APK ready: $(Join-Path $taskRoot 'Memoraid.apk')"
