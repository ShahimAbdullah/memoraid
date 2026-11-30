plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

android {
    namespace = "pk.memoraid.memoraid_mobile"
    compileSdk = 36
    ndkVersion = flutter.ndkVersion

    // This shell has no C/C++ source, so the CMake step is skipped and the
    // precompiled Flutter libraries are packaged compressed (smaller APK file).
    // A development APK keeps their debug symbols; a release APK has them
    // stripped with the NDK given by memoraid.ndkPath.
    val precompiledDebug = project.hasProperty("memoraid.precompiledDebug")
    val precompiledRelease = project.hasProperty("memoraid.precompiledRelease")
    if (precompiledDebug || precompiledRelease) {
        externalNativeBuild.cmake.path = null
        packagingOptions.jniLibs.useLegacyPackaging = true
    }
    if (precompiledDebug) {
        packagingOptions.jniLibs.keepDebugSymbols.add("**/*.so")
    }
    if (project.hasProperty("memoraid.ndkPath")) {
        ndkPath = project.property("memoraid.ndkPath") as String
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        // TODO: Specify your own unique Application ID (https://developer.android.com/studio/build/application-id.html).
        applicationId = "pk.memoraid.memoraid_mobile"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = 24
        targetSdk = flutter.targetSdkVersion
        // Uses the version code from pubspec.yaml. When using split APKs, 1000 * ABI_VERSION
        // is added automatically by Flutter. (https://developer.android.com/studio/build/configure-apk-splits#configure-APK-versions)
        // You can force using the value of versionCode by specifying the `-P force-version-code-ignoring-abi=true`
        // flag during build.
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    buildTypes {
        release {
            // TODO: Add your own signing config for the release build.
            // Signing with the debug keys for now, so `flutter run --release` works.
            signingConfig = signingConfigs.getByName("debug")
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}

dependencies {
    implementation("androidx.core:core:1.13.1")
}
