# Android app

This is a Flutter Android shell that displays the same Memoraid interface and communicates with the same server as the browser app. It adds Android location permission handling, external phone/SMS/navigation links, a connection error/retry screen, and native PDF export. It is not a rewrite of the screens in Flutter widgets.

Version 1.0.3 includes the documented-MMSE research questionnaire through the shared app. Version 1.0.2 added a native image picker for MRI Research. It opens the app directly without a Connect screen. Older saved defaults are migrated to the URL supplied at build time. The gear icon returns to connection settings if the PC's address changes. The PC server now starts in the background at Windows sign-in; see [demo instructions](../SUPERVISOR-DEMO.md).

**Current status:** `D:\Project\memoraid\Memoraid.apk` is available as a signed debug APK (about 340 MiB). Android packaging, APK Signature Scheme v2 verification, package alignment checks, and Flutter analysis passed. Physical-device behavior remains unverified. See [installation instructions](INSTALL-APK.md) and [verification details](../VERIFICATION.md).

## Prepare and build

Install Flutter stable and Android Studio with Android SDK platform 36 if they are not available, and run `flutter doctor`. On the development machine a project-local Flutter checkout is in `../tools/flutter`. The permission plugin is pinned to a compatible stable version; the app supports Android API 24 and newer.

```powershell
cd D:\Project\memoraid\mobile
.\Setup-Android.cmd
..\tools\flutter\bin\flutter.bat analyze
..\tools\flutter\bin\flutter.bat run --dart-define=MEMORAID_URL=http://10.0.2.2:3000
```

Start the Node server first. `10.0.2.2` is the Android emulator’s address for the host computer. On a physical phone, run `../Start-Memoraid-Mobile.cmd`, connect both devices to the same Wi-Fi, and enter `http://YOUR-COMPUTER-IP:3000` on the app's connection screen. It remembers the address. Use HTTPS for deployment; HTTP geolocation on a LAN IP is normally unavailable because it is not a secure context.

For local testing with a USB-connected phone, you may use Android port forwarding:

```powershell
adb reverse tcp:3000 tcp:3000
..\tools\flutter\bin\flutter.bat run --dart-define=MEMORAID_URL=http://localhost:3000
```

Rebuild the testing APK using the supplied launcher:

```powershell
.\Build-Apk.cmd -ServerUrl http://10.0.2.2:3000
```

Outputs: `build/app/outputs/flutter-apk/app-debug.apk` and `D:\Project\memoraid\Memoraid.apk`. Change the server address on the app's connection screen for a physical phone. On this development machine, the launcher uses project-local Java/SDK files, the project-local Gradle distribution, and a project-local dependency cache. Plugins use the runner's AGP/Kotlin versions and compile SDK 36. Kotlin incremental caches are disabled, and compilation runs in-process. The `memoraid.precompiledDebug` build flag retains and compresses precompiled native libraries, avoiding an NDK download for this shell's debug APK. Standard release builds retain Flutter's NDK setup.

For a release build, deploy the backend using HTTPS and supply its URL:

```powershell
flutter build apk --release --dart-define=MEMORAID_URL=https://your-domain.example
```

Set up your own signing key before distributing a release APK. Release builds refuse an HTTP app URL. The setup script enables cleartext traffic only in the debug manifest.

The backend must remain available. The APK does not bundle a private SQLite server and does not function as an offline medical service. In-app reminders and caregiver polling operate while the app is open; native background push and background GPS services are not implemented. The top back arrow returns to the connection screen. Use the webpage's app navigation for workflow screens.

## References

- [Official WebView plugin](https://pub.dev/packages/webview_flutter)
- [Android WebView geolocation permissions](https://pub.dev/documentation/webview_flutter_android/latest/)
- [PDF printing package](https://pub.dev/packages/printing)
