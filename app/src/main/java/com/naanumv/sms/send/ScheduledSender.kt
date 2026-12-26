package com.naanumv.sms.send

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import com.naanumv.sms.data.Scheduled
import com.naanumv.sms.data.ScheduledMessage
import com.naanumv.sms.mms.MmsTransport
import com.naanumv.sms.notify.Notifier

/**
 * Sends scheduled messages on time. One exact alarm is set for the next message that is due; it
 * fires on the minute even when the phone is asleep (Doze). When it fires, every message that is due
 * goes, and the alarm moves to the next one. After a restart, a change of time or an app update the
 * alarm is set again; messages whose time passed while the phone was off go at once, and the person
 * is told they went late.
 */
object ScheduledSender {
    /** A message more than this late (the phone was off) is reported as sent late. */
    private const val LATE_MS = 2 * 60 * 1000L

    private fun alarmIntent(context: Context): PendingIntent = PendingIntent.getBroadcast(
        context, 0, Intent(context, Receiver::class.java).setAction(ACTION_SEND),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    )

    /** Sets (or clears) the alarm for the next scheduled message. */
    fun reschedule(context: Context) {
        val app = context.applicationContext
        val manager = app.getSystemService(AlarmManager::class.java) ?: return
        val next = Scheduled.all(app).minByOrNull { it.at }
        val pending = alarmIntent(app)
        if (next == null) {
            manager.cancel(pending)
            return
        }
        val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()
        if (exact) manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.at, pending)
        else manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.at, pending)
    }

    /** True when the phone lets this app use exact alarms (it does by default). */
    fun exactAllowed(context: Context): Boolean {
        val manager = context.getSystemService(AlarmManager::class.java) ?: return false
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()
    }

    /** Sends every message that is due now, then sets the alarm for the next one. */
    fun sendDue(context: Context) {
        val app = context.applicationContext
        val now = System.currentTimeMillis()
        val due = Scheduled.all(app).filter { it.at <= now + 1000 }
        if (due.isNotEmpty()) {
            Scheduled.remove(app, due.map { it.id })
            due.forEach { item ->
                send(app, item)
                if (now - item.at > LATE_MS) Notifier.showSentLate(app, item.threadId, item.addresses.first(), item.at)
            }
        }
        reschedule(app)
    }

    /** Sends one now, the same way the chat would: SMS to one person, MMS to a group. */
    fun send(context: Context, item: ScheduledMessage) {
        if (item.addresses.size > 1) MmsTransport.send(context, item.addresses, item.body, emptyList(), item.subId)
        else SmsSender.send(context, item.addresses, item.body, item.subId)
    }

    const val ACTION_SEND = "com.naanumv.sms.SEND_SCHEDULED"

    private val HANDLED = setOf(
        ACTION_SEND,
        Intent.ACTION_BOOT_COMPLETED,
        Intent.ACTION_TIME_CHANGED,
        Intent.ACTION_TIMEZONE_CHANGED,
        Intent.ACTION_MY_PACKAGE_REPLACED,
        "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED",
    )

    /** The alarm, and the phone's restart, time change and app update. */
    class Receiver : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            if (intent.action !in HANDLED) return
            val result = goAsync()
            Thread {
                try {
                    sendDue(context)
                } finally {
                    result.finish()
                }
            }.start()
        }
    }
}
