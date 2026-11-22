package pk.memoraid.memoraid_mobile

import android.app.Activity
import android.content.Intent
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    private var pendingImage: MethodChannel.Result? = null
    private val imageRequestCode = 7461

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "pk.memoraid/images")
            .setMethodCallHandler { call, result ->
                if (call.method != "pickImage") {
                    result.notImplemented()
                } else if (pendingImage != null) {
                    result.error("PICKER_BUSY", "An image picker is already open.", null)
                } else {
                    pendingImage = result
                    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "image/*"
                        putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("image/png", "image/jpeg", "image/webp"))
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                    try {
                        startActivityForResult(intent, imageRequestCode)
                    } catch (_: Exception) {
                        pendingImage = null
                        result.error("PICKER_UNAVAILABLE", "The image picker could not open.", null)
                    }
                }
            }
        val preferences = getSharedPreferences("memoraid", MODE_PRIVATE)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "pk.memoraid/settings")
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "getLaunchServerUrl" -> {
                        val builtInUrl = call.arguments as String
                        val previousBuiltInUrl = preferences.getString("buildServerUrl", null)
                        val launchUrl = if (previousBuiltInUrl == builtInUrl) {
                            preferences.getString("serverUrl", builtInUrl) ?: builtInUrl
                        } else {
                            builtInUrl
                        }
                        preferences.edit().putString("buildServerUrl", builtInUrl)
                            .putString("serverUrl", launchUrl).apply()
                        result.success(launchUrl)
                    }
                    "getServerUrl" -> result.success(preferences.getString("serverUrl", null))
                    "setServerUrl" -> {
                        preferences.edit().putString("serverUrl", call.arguments as String).apply()
                        result.success(null)
                    }
                    else -> result.notImplemented()
                }
            }
    }
    @Deprecated("Android activity result callback")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == imageRequestCode) {
            val callback = pendingImage
            pendingImage = null
            val uri = if (resultCode == Activity.RESULT_OK) data?.data else null
            callback?.success(if (uri == null) emptyList<String>() else listOf(uri.toString()))
        }
    }

}
