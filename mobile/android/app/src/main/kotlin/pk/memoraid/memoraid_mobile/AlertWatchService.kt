package pk.memoraid.memoraid_mobile

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import android.os.IBinder
import android.webkit.CookieManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit

/**
 * Runs on the caregiver's phone so that a patient's SOS arrives even when Memoraid is closed.
 * Every 20 seconds it asks the server for the linked patients' alerts, using the same signed-in
 * session as the app, and raises a loud notification for each new SOS or worrying test result.
 */
class AlertWatchService : Service() {
    private var worker: ScheduledExecutorService? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        intent?.getStringExtra("origin")?.let { prefs(this).edit().putString("origin", it).apply() }
        channels()
        val ongoing: Notification = NotificationCompat.Builder(this, QUIET)
            .setSmallIcon(R.drawable.ic_stat_reminder)
            .setContentTitle("Memoraid is watching for alerts")
            .setContentText("You will be told if your patient sends an SOS.")
            .setOngoing(true)
            .setContentIntent(openApp())
            .build()
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(ONGOING_ID, ongoing, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
            } else {
                startForeground(ONGOING_ID, ongoing)
            }
        } catch (_: Exception) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (worker == null) {
            worker = Executors.newSingleThreadScheduledExecutor().also {
                it.scheduleWithFixedDelay({ check() }, 0, 20, TimeUnit.SECONDS)
            }
        }
        return START_STICKY
    }

    override fun onDestroy() {
        worker?.shutdownNow()
        worker = null
        super.onDestroy()
    }

    private fun check() {
        try {
            val origin = prefs(this).getString("origin", null) ?: return
            val cookie = CookieManager.getInstance().getCookie(origin) ?: return
            val connection = URL("$origin/api/state").openConnection() as HttpURLConnection
            connection.connectTimeout = 15000
            connection.readTimeout = 15000
            connection.setRequestProperty("Cookie", cookie)
            try {
                if (connection.responseCode == 401) { stopSelf(); return }
                if (connection.responseCode != 200) return
                announce(JSONObject(connection.inputStream.bufferedReader().readText()))
            } finally {
                connection.disconnect()
            }
        } catch (_: Exception) {
            // No network just now; the next check tries again.
        }
    }

    private fun announce(state: JSONObject) {
        val patients = state.optJSONArray("patients") ?: return
        val seen = (prefs(this).getStringSet("seen", emptySet()) ?: emptySet()).toMutableSet()
        val first = !prefs(this).getBoolean("started", false)
        for (i in 0 until patients.length()) {
            val patient = patients.getJSONObject(i)
            val name = patient.getJSONObject("user").optString("name")
            val alerts = patient.getJSONObject("state").optJSONArray("alerts") ?: continue
            for (j in 0 until alerts.length()) {
                val alert = alerts.getJSONObject(j)
                val type = alert.optString("type")
                val id = alert.optString("id")
                if ((type != "sos" && type != "screening") || alert.optBoolean("acknowledged") || !seen.add(id)) continue
                // Old alerts are not announced the first time watching starts; a recent SOS is.
                if (first && !isRecent(alert.optString("at"))) continue
                // The app shows its own full-screen alert while it is open.
                if (!MainActivity.visible) show(id, if (type == "sos") "SOS: $name needs help" else "Memory test alert", alert.optString("message"))
            }
        }
        prefs(this).edit().putStringSet("seen", seen).putBoolean("started", true).apply()
    }

    private fun isRecent(at: String): Boolean {
        return try {
            val format = java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", java.util.Locale.US)
            format.timeZone = java.util.TimeZone.getTimeZone("UTC")
            System.currentTimeMillis() - (format.parse(at.take(19))?.time ?: 0L) < 60 * 60 * 1000
        } catch (_: Exception) {
            false
        }
    }

    private fun show(id: String, title: String, message: String) {
        val notification = NotificationCompat.Builder(this, URGENT)
            .setSmallIcon(R.drawable.ic_stat_reminder)
            .setContentTitle(title)
            .setContentText(message)
            .setStyle(NotificationCompat.BigTextStyle().bigText(message))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM))
            .setVibrate(longArrayOf(0, 600, 300, 600, 300, 600))
            .setAutoCancel(true)
            .setContentIntent(openApp())
            .build()
        try {
            NotificationManagerCompat.from(this).notify(id.hashCode(), notification)
        } catch (_: SecurityException) {
            // Notifications are turned off for Memoraid.
        }
    }

    private fun openApp() = PendingIntent.getActivity(
        this, 0,
        Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    private fun channels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(NotificationManager::class.java) ?: return
        manager.createNotificationChannel(NotificationChannel(QUIET, "Watching for alerts", NotificationManager.IMPORTANCE_LOW))
        manager.createNotificationChannel(NotificationChannel(URGENT, "SOS alerts", NotificationManager.IMPORTANCE_HIGH).apply {
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 600, 300, 600, 300, 600)
            setSound(
                RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
                AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build(),
            )
        })
    }

    companion object {
        private const val QUIET = "memoraid_watch"
        private const val URGENT = "memoraid_sos"
        private const val ONGOING_ID = 7101

        private fun prefs(context: Context) = context.getSharedPreferences("memoraid_watch", Context.MODE_PRIVATE)

        fun start(context: Context, origin: String) {
            ContextCompat.startForegroundService(context, Intent(context, AlertWatchService::class.java).putExtra("origin", origin))
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, AlertWatchService::class.java))
            prefs(context).edit().clear().apply()
        }
    }
}
