package pk.memoraid.memoraid_mobile

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.provider.MediaStore
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.util.Base64
import androidx.core.content.FileProvider
import java.io.File
import java.util.Locale
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    private var pendingImage: MethodChannel.Result? = null
    private val imageRequestCode = 7461
    private val cameraRequestCode = 7462
    private val saveRequestCode = 7463
    private var cameraUri: Uri? = null
    private var pendingSave: MethodChannel.Result? = null
    private var pendingSaveBytes: ByteArray? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private var speechChannel: MethodChannel? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "pk.memoraid/images")
            .setMethodCallHandler { call, result ->
                if (call.method == "captureImage") {
                    captureImage(result)
                } else if (call.method != "pickImage") {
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
        // Text-to-speech for read-aloud and spoken medicine reminders (Android WebView has no speechSynthesis).
        speechChannel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "pk.memoraid/speech")
        tts = TextToSpeech(this) { status ->
            ttsReady = status == TextToSpeech.SUCCESS
            if (ttsReady) {
                tts?.language = Locale.US
                tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                    override fun onStart(utteranceId: String?) {}
                    override fun onDone(utteranceId: String?) { finished(utteranceId) }
                    @Deprecated("Deprecated in Java")
                    override fun onError(utteranceId: String?) { finished(utteranceId) }
                })
            }
        }
        speechChannel?.setMethodCallHandler { call, result ->
            when (call.method) {
                "speak" -> {
                    if (!ttsReady) {
                        result.error("TTS_UNAVAILABLE", "Text-to-speech is not ready on this phone.", null)
                    } else {
                        val text = call.argument<String>("text") ?: ""
                        val id = call.argument<String>("id") ?: ""
                        val rate = (call.argument<Double>("rate") ?: 1.0).toFloat()
                        tts?.setSpeechRate(rate.coerceIn(0.5f, 2.0f))
                        tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, id)
                        result.success(true)
                    }
                }
                "stop" -> { tts?.stop(); result.success(null) }
                "available" -> result.success(ttsReady)
                else -> result.notImplemented()
            }
        }
        // Save downloads (stories, melodies, instrumentals) where the user chooses.
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "pk.memoraid/files")
            .setMethodCallHandler { call, result ->
                if (call.method != "saveFile") {
                    result.notImplemented()
                } else if (pendingSave != null) {
                    result.error("SAVE_BUSY", "A save dialog is already open.", null)
                } else {
                    try {
                        pendingSaveBytes = Base64.decode(call.argument<String>("data") ?: "", Base64.DEFAULT)
                        pendingSave = result
                        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                            addCategory(Intent.CATEGORY_OPENABLE)
                            type = call.argument<String>("mime") ?: "application/octet-stream"
                            putExtra(Intent.EXTRA_TITLE, call.argument<String>("name") ?: "memoraid-download")
                        }
                        startActivityForResult(intent, saveRequestCode)
                    } catch (_: Exception) {
                        pendingSave = null
                        pendingSaveBytes = null
                        result.error("SAVE_UNAVAILABLE", "The save dialog could not open.", null)
                    }
                }
            }
        // Phone reminders that sound while the app is closed (see ReminderAlarms.kt).
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "pk.memoraid/reminders")
            .setMethodCallHandler { call, result ->
                try {
                    when (call.method) {
                        "sync" -> { ReminderScheduler.sync(this, call.arguments as String); result.success(ReminderScheduler.status(this)) }
                        "status" -> result.success(ReminderScheduler.status(this))
                        "test" -> {
                            val sample = org.json.JSONObject()
                                .put("id", "memoraid-test")
                                .put("title", "Memoraid reminder")
                                .put("body", "This is how your reminders will sound when the app is closed.")
                                .put("speech", "This is a Memoraid reminder. Your reminders will sound like this.")
                            ReminderScheduler.alert(this, sample) {}
                            result.success(true)
                        }
                        "exactAlarmSettings" -> {
                            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.S) {
                                startActivity(Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:$packageName")))
                            }
                            result.success(null)
                        }
                        else -> result.notImplemented()
                    }
                } catch (error: Exception) {
                    result.error("REMINDERS_FAILED", error.message ?: "Reminders could not be updated.", null)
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
    private fun finished(utteranceId: String?) {
        runOnUiThread { speechChannel?.invokeMethod("done", utteranceId ?: "") }
    }

    private fun captureImage(result: MethodChannel.Result) {
        if (pendingImage != null) {
            result.error("PICKER_BUSY", "An image picker is already open.", null)
            return
        }
        try {
            val folder = File(cacheDir, "images").apply { mkdirs() }
            val photo = File(folder, "photo-" + System.currentTimeMillis() + ".jpg")
            val uri = FileProvider.getUriForFile(this, packageName + ".fileprovider", photo)
            cameraUri = uri
            pendingImage = result
            val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                putExtra(MediaStore.EXTRA_OUTPUT, uri)
                addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            startActivityForResult(intent, cameraRequestCode)
        } catch (_: Exception) {
            pendingImage = null
            cameraUri = null
            result.error("CAMERA_UNAVAILABLE", "The camera could not open.", null)
        }
    }

    companion object {
        /** True while Memoraid is on screen; the web page then shows reminders itself. */
        @Volatile var visible = false
    }

    override fun onResume() { super.onResume(); visible = true }

    override fun onPause() { visible = false; super.onPause() }

    override fun onDestroy() {
        tts?.shutdown()
        tts = null
        super.onDestroy()
    }

    @Deprecated("Android activity result callback")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == cameraRequestCode) {
            val callback = pendingImage
            pendingImage = null
            val uri = cameraUri
            cameraUri = null
            callback?.success(if (resultCode == Activity.RESULT_OK && uri != null) listOf(uri.toString()) else emptyList<String>())
            return
        }
        if (requestCode == saveRequestCode) {
            val callback = pendingSave
            val bytes = pendingSaveBytes
            pendingSave = null
            pendingSaveBytes = null
            val uri = if (resultCode == Activity.RESULT_OK) data?.data else null
            if (uri == null || bytes == null) {
                callback?.success(false)
            } else {
                try {
                    contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
                    callback?.success(true)
                } catch (_: Exception) {
                    callback?.error("SAVE_FAILED", "The file could not be saved.", null)
                }
            }
            return
        }
        if (requestCode == imageRequestCode) {
            val callback = pendingImage
            pendingImage = null
            val uri = if (resultCode == Activity.RESULT_OK) data?.data else null
            callback?.success(if (uri == null) emptyList<String>() else listOf(uri.toString()))
        }
    }

}
