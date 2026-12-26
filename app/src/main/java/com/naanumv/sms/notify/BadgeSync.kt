package com.naanumv.sms.notify

import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.naanumv.sms.R
import com.naanumv.sms.data.SmsRepository
import com.naanumv.sms.data.Spam
import com.naanumv.sms.ui.MainActivity
import com.naanumv.sms.util.Recipients

/**
 * Keeps the number on the app icon equal to every unread message, like other messaging apps.
 * Launchers count notifications, so unread messages that have no chat notification of their own
 * (they came before MV SMS, or their notification was swiped away) are added up in one quiet
 * "unread messages" notification. Spam chats and chats set to Off are left out.
 */
object BadgeSync {
    const val CHANNEL = "unread_count"
    private const val ID = 2_500_000

    private val worker = java.util.concurrent.Executors.newSingleThreadExecutor()
    private val pending = java.util.concurrent.atomic.AtomicBoolean(false)

    /** Many calls close together (marking hundreds of chats read) give one recount, not hundreds. */
    fun refreshAsync(context: Context) {
        val app = context.applicationContext
        if (!pending.compareAndSet(false, true)) return
        worker.execute {
            pending.set(false)
            refresh(app)
        }
    }

    @Synchronized
    fun refresh(context: Context) {
        val notices = NotificationManagerCompat.from(context)
        val recipients = SmsRepository.threadRecipients(context)
        val spam = Spam.keys(context)
        val showing = try {
            context.getSystemService(NotificationManager::class.java).activeNotifications.map { it.id }.toSet()
        } catch (e: Exception) {
            emptySet()
        }
        var messages = 0
        var chats = 0
        SmsRepository.conversations(context).filter { it.unread > 0 }.forEach { c ->
            val people = recipients[c.threadId].orEmpty().ifEmpty { listOf(c.address) }
            if (Recipients.groupKey(people) in spam) return@forEach
            if (ChatAlerts.find(context, people)?.mode == ChatAlerts.Mode.OFF) return@forEach
            if (c.threadId.toInt() in showing) return@forEach
            messages += c.unread
            chats++
        }
        if (messages == 0) {
            notices.cancel(ID)
            return
        }
        val open = PendingIntent.getActivity(
            context, ID, Intent(context, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val notification = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(context.resources.getQuantityString(R.plurals.badge_unread_title, messages, messages))
            .setContentText(context.resources.getQuantityString(R.plurals.badge_unread_text, chats, chats))
            .setContentIntent(open)
            .setNumber(messages)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .build()
        try {
            notices.notify(ID, notification)
        } catch (e: SecurityException) {
            // Notifications are off.
        }
    }
}
