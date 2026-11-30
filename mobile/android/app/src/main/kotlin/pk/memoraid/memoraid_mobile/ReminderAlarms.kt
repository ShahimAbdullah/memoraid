package pk.memoraid.memoraid_mobile

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone

/**
 * Phone reminders that fire while Memoraid is closed.
 *
 * The web app sends the patient's schedule (namaz, meals, health and medicine) through
 * the "pk.memoraid/reminders" channel. Each reminder gets one exact alarm for its next
 * time; when it fires, ReminderReceiver shows a notification, speaks it aloud, and
 * schedules the following occurrence. Times are in Pakistan time, like the web app.
 * While the app is on screen the web page shows its own reminder, so the phone alert is skipped.
 */
object ReminderScheduler {
    private const val PREFS = "memoraid_reminders"
    const val CHANNEL = "memoraid_reminders"
    const val ACTION = "pk.memoraid.REMINDER"
    private val zone: TimeZone = TimeZone.getTimeZone("Asia/Karachi")

    fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun enabled(context: Context) = prefs(context).getBoolean("enabled", false)

    /** Replaces the stored schedule and re-arms every alarm. */
    fun sync(context: Context, payload: String) {
        val data = JSONObject(payload)
        val enabled = data.optBoolean("enabled", false)
        val items = data.optJSONArray("items") ?: JSONArray()
        prefs(context).edit().putBoolean("enabled", enabled).putString("items", items.toString()).apply()
        rescheduleAll(context)
    }

    fun items(context: Context): List<JSONObject> {
        val array = JSONArray(prefs(context).getString("items", "[]") ?: "[]")
        return (0 until array.length()).map { array.getJSONObject(it) }
    }

    fun rescheduleAll(context: Context) {
        val previous = prefs(context).getStringSet("scheduled", emptySet()) ?: emptySet()
        previous.forEach { cancel(context, it) }
        val scheduled = mutableSetOf<String>()
        if (enabled(context)) {
            for (item in items(context)) {
                if (schedule(context, item)) scheduled.add(item.getString("id"))
            }
        }
        prefs(context).edit().putStringSet("scheduled", scheduled).apply()
    }

    private fun pendingIntent(context: Context, id: String, flags: Int): PendingIntent? {
        val intent = Intent(context, ReminderReceiver::class.java).setAction(ACTION).putExtra("id", id)
        return PendingIntent.getBroadcast(context, id.hashCode(), intent, flags or PendingIntent.FLAG_IMMUTABLE)
    }

    private fun cancel(context: Context, id: String) {
        val alarms = context.getSystemService(AlarmManager::class.java) ?: return
        pendingIntent(context, id, PendingIntent.FLAG_NO_CREATE)?.let { alarms.cancel(it); it.cancel() }
    }

    /** Arms the next occurrence of one reminder. Returns false when it has no future time. */
    fun schedule(context: Context, item: JSONObject, after: Long = System.currentTimeMillis()): Boolean {
        val id = item.optString("id")
        val at = nextTime(item, after) ?: return false
        val alarms = context.getSystemService(AlarmManager::class.java) ?: return false
        val intent = pendingIntent(context, id, PendingIntent.FLAG_UPDATE_CURRENT) ?: return false
        val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms()
        if (exact) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
        else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
        return true
    }

    private fun dateText(c: Calendar) =
        String.format(Locale.US, "%04d-%02d-%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH))

    fun today(): String = dateText(Calendar.getInstance(zone))

    /** Next time after [after] that matches the reminder's time, weekdays, date range and skip date. */
    fun nextTime(item: JSONObject, after: Long): Long? {
        val parts = item.optString("time").split(":")
        val hour = parts.getOrNull(0)?.toIntOrNull() ?: return null
        val minute = parts.getOrNull(1)?.toIntOrNull() ?: return null
        val days = item.optJSONArray("days")?.let { a -> (0 until a.length()).map { a.getInt(it) }.toSet() } ?: (0..6).toSet()
        val start = item.optString("start")
        val end = item.optString("end")
        val skip = item.optString("skip")
        val c = Calendar.getInstance(zone).apply { timeInMillis = after }
        c.set(Calendar.HOUR_OF_DAY, hour); c.set(Calendar.MINUTE, minute); c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0)
        repeat(400) {
            val date = dateText(c)
            val ok = c.timeInMillis > after &&
                days.contains(c.get(Calendar.DAY_OF_WEEK) - 1) &&
                (start.isEmpty() || date >= start) && (end.isEmpty() || date <= end) && date != skip
            if (ok) return c.timeInMillis
            if (end.isNotEmpty() && date > end) return null
            c.add(Calendar.DAY_OF_MONTH, 1)
        }
        return null
    }

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        if (manager.getNotificationChannel(CHANNEL) != null) return
        manager.createNotificationChannel(NotificationChannel(CHANNEL, "Reminders", NotificationManager.IMPORTANCE_HIGH).apply {
            description = "Namaz, meal, health and medicine reminders"
            enableVibration(true)
        })
    }

    /** Shows the notification and speaks the reminder aloud. [done] runs when speaking ends. */
    fun alert(context: Context, item: JSONObject, done: () -> Unit) {
        ensureChannel(context)
        val open = PendingIntent.getActivity(
            context, 0,
            Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notification = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_reminder)
            .setContentTitle(item.optString("title", "Memoraid reminder"))
            .setContentText(item.optString("body"))
            .setStyle(NotificationCompat.BigTextStyle().bigText(item.optString("body")))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setAutoCancel(true)
            .setContentIntent(open)
            .build()
        try {
            NotificationManagerCompat.from(context).notify(item.optString("id").hashCode(), notification)
        } catch (_: SecurityException) {
            // Notification permission was turned off; still speak the reminder.
        }
        speak(context, item.optString("speech").ifBlank { item.optString("body") }, done)
    }

    private fun speak(context: Context, text: String, done: () -> Unit) {
        if (text.isBlank()) { done(); return }
        val handler = Handler(Looper.getMainLooper())
        var tts: TextToSpeech? = null
        var finished = false
        val finish = {
            handler.post {
                if (!finished) { finished = true; tts?.shutdown(); done() }
            }
        }
        handler.postDelayed({ finish() }, 9000)
        tts = TextToSpeech(context.applicationContext) { status ->
            val engine = tts
            if (status != TextToSpeech.SUCCESS || engine == null) { finish(); return@TextToSpeech }
            engine.language = Locale.US
            engine.setSpeechRate(0.9f)
            engine.setAudioAttributes(
                AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build(),
            )
            engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(utteranceId: String?) {}
                override fun onDone(utteranceId: String?) { finish() }
                @Deprecated("Deprecated in Java")
                override fun onError(utteranceId: String?) { finish() }
            })
            engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, "memoraid-reminder")
        }
    }

    fun status(context: Context): Map<String, Any> {
        val alarms = context.getSystemService(AlarmManager::class.java)
        return mapOf(
            "enabled" to enabled(context),
            "notifications" to NotificationManagerCompat.from(context).areNotificationsEnabled(),
            "exact" to (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms?.canScheduleExactAlarms() == true),
            "count" to (prefs(context).getStringSet("scheduled", emptySet())?.size ?: 0),
        )
    }
}

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getStringExtra("id") ?: return
        if (!ReminderScheduler.enabled(context)) return
        val item = ReminderScheduler.items(context).firstOrNull { it.optString("id") == id } ?: return
        // Arm tomorrow's (or the next scheduled day's) occurrence first.
        ReminderScheduler.schedule(context, item, System.currentTimeMillis() + 60_000)
        if (item.optString("skip") == ReminderScheduler.today()) return
        if (MainActivity.visible) return
        val pending = goAsync()
        ReminderScheduler.alert(context, item) { pending.finish() }
    }
}

/** Alarms are cleared when the phone restarts, the app updates, or the clock changes. */
class ReminderRestoreReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        ReminderScheduler.rescheduleAll(context)
    }
}
