package com.naanumv.sms.notify

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.telephony.SmsManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.Person
import androidx.core.app.RemoteInput
import androidx.core.content.ContextCompat
import com.naanumv.sms.R
import com.naanumv.sms.data.Contacts
import com.naanumv.sms.data.SmsRepository
import com.naanumv.sms.ui.ConversationActivity
import com.naanumv.sms.ui.MainActivity
import com.naanumv.sms.ui.MessageAdapter
import com.naanumv.sms.util.TextTools

object Notifier {
    const val CHANNEL_ALERTS = "alerts"
    const val CHANNEL_UPDATES = "updates"
    const val KEY_REPLY = "reply_text"
    private const val FAILED_OFFSET = 1_000_000
    private const val LATE_OFFSET = 4_000_000
    private const val MMS_ID = 2_000_000

    /** SmsManager.MMS_ERROR_DATA_DISABLED, added in Android 11. */
    private const val MMS_ERROR_DATA_DISABLED = 11

    fun createChannels(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java)
        ChatAlerts.createChannels(context)
        manager.createNotificationChannel(
            NotificationChannel(BadgeSync.CHANNEL, context.getString(R.string.channel_unread_count), NotificationManager.IMPORTANCE_LOW).apply {
                setSound(null, null)
                enableVibration(false)
                setShowBadge(true)
            }
        )
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_UPDATES, context.getString(R.string.channel_updates), NotificationManager.IMPORTANCE_DEFAULT)
        )
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_ALERTS, context.getString(R.string.channel_alerts), NotificationManager.IMPORTANCE_DEFAULT)
        )
    }

    private fun allowed(context: Context): Boolean =
        Build.VERSION.SDK_INT < 33 ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED

    private fun mutableFlag(): Int = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0

    /** Shows the unread messages of a conversation, with Reply and Mark as read. */
    fun showIncoming(context: Context, threadId: Long, announce: Boolean = false) {
        if (!allowed(context)) return
        val allUnread = SmsRepository.messages(context, threadId).filter { it.isIncoming && !it.read }
        val unread = allUnread.takeLast(6)
        if (unread.isEmpty()) {
            cancel(context, threadId)
            return
        }
        val address = unread.last().address
        val people = SmsRepository.recipientsOf(context, threadId)
        // Chats the person moved to Spam stay quiet; their messages wait in the Spam filter.
        if (com.naanumv.sms.data.Spam.isSpam(context, people.ifEmpty { listOf(address) })) {
            cancel(context, threadId)
            return
        }
        // Its type's sound, or the chat's own exception; null when this chat's notifications are off.
        val channel = ChatAlerts.channelFor(context, people.ifEmpty { listOf(address) }) ?: run {
            cancel(context, threadId)
            return
        }
        val me = Person.Builder().setName(context.getString(R.string.you)).build()
        val style = NotificationCompat.MessagingStyle(me)
        if (people.size > 1) {
            style.setGroupConversation(true)
            style.setConversationTitle(Contacts.groupName(context, people))
        }
        unread.forEach { m ->
            val sender = Person.Builder().setName(Contacts.displayName(context, m.address)).setKey(m.address).build()
            val text = (m.parts.map { MessageAdapter.partLabel(context, it) } + m.body).filter { it.isNotEmpty() }
            style.addMessage(text.joinToString(": "), m.date, sender)
        }

        val id = threadId.toInt()
        val open = PendingIntent.getActivity(
            context, id, ConversationActivity.intent(context, threadId, address),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val replyIntent = Intent(context, NotificationActionReceiver::class.java)
            .setAction(NotificationActionReceiver.ACTION_REPLY)
            .putExtra(NotificationActionReceiver.EXTRA_THREAD, threadId)
            .putExtra(NotificationActionReceiver.EXTRA_ADDRESS, address)
        val replyPending = PendingIntent.getBroadcast(
            context, id, replyIntent, PendingIntent.FLAG_UPDATE_CURRENT or mutableFlag()
        )
        val remoteInput = RemoteInput.Builder(KEY_REPLY).setLabel(context.getString(R.string.reply_hint)).build()
        val reply = NotificationCompat.Action.Builder(R.drawable.ic_notification, context.getString(R.string.reply), replyPending)
            .addRemoteInput(remoteInput)
            .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY)
            .setShowsUserInterface(false)
            .build()
        val readIntent = Intent(context, NotificationActionReceiver::class.java)
            .setAction(NotificationActionReceiver.ACTION_MARK_READ)
            .putExtra(NotificationActionReceiver.EXTRA_THREAD, threadId)
        val readPending = PendingIntent.getBroadcast(
            context, id, readIntent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val markRead = NotificationCompat.Action.Builder(R.drawable.ic_notification, context.getString(R.string.mark_read), readPending)
            .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_MARK_AS_READ)
            .setShowsUserInterface(false)
            .build()

        val builder = NotificationCompat.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(ContextCompat.getColor(context, R.color.out_start))
            .setStyle(style)
            .setContentIntent(open)
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            // Each chat's notification carries its own unread count; launchers that show numbers add them up.
            .setNumber(allUnread.size)
            .setBadgeIconType(NotificationCompat.BADGE_ICON_SMALL)
        // With two SIMs, say which SIM the message came to.
        com.naanumv.sms.data.Sims.active(context).takeIf { it.size > 1 }
            ?.firstOrNull { it.subId == unread.last().subId }
            ?.let { builder.setSubText(context.getString(R.string.received_on_sim, it.label(context))) }
        // A one-time code gets its own Copy button, so it can be pasted without opening the app.
        TextTools.oneTimeCode(unread.last().body)?.let { code ->
            val copyIntent = Intent(context, NotificationActionReceiver::class.java)
                .setAction(NotificationActionReceiver.ACTION_COPY_CODE)
                .putExtra(NotificationActionReceiver.EXTRA_THREAD, threadId)
                .putExtra(NotificationActionReceiver.EXTRA_CODE, code)
            val copyPending = PendingIntent.getBroadcast(
                context, id, copyIntent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
            )
            builder.addAction(
                NotificationCompat.Action.Builder(
                    R.drawable.ic_notification, context.getString(R.string.copy_code, code), copyPending
                ).setShowsUserInterface(false).build()
            )
        }
        // Swiping it away moves its count into the quiet "unread messages" total, so the icon stays right.
        val dismissed = Intent(context, NotificationActionReceiver::class.java).setAction(NotificationActionReceiver.ACTION_BADGE)
        builder.setDeleteIntent(
            PendingIntent.getBroadcast(context, id, dismissed, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        )
        builder.addAction(reply).addAction(markRead)
        post(context, id, builder.build())
        BadgeSync.refresh(context)
        // Read aloud, if turned on; silent chats stay silent.
        if (announce && channel != ChatAlerts.CHANNEL_SILENT) {
            val last = unread.last()
            val sender = if (people.size > 1) context.getString(
                R.string.read_aloud_in_group, Contacts.displayName(context, last.address), Contacts.groupName(context, people)
            ) else Contacts.displayName(context, last.address)
            ReadAloud.announce(context, sender, last.body)
        }
    }

    fun showFailed(context: Context, threadId: Long, address: String) {
        if (!allowed(context)) return
        val open = PendingIntent.getActivity(
            context, FAILED_OFFSET + threadId.toInt(), ConversationActivity.intent(context, threadId, address),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val notification = NotificationCompat.Builder(context, CHANNEL_ALERTS)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(context.getString(R.string.not_sent_title))
            .setContentText(context.getString(R.string.not_sent_text, Contacts.displayName(context, address)))
            .setContentIntent(open)
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_ERROR)
            .build()
        post(context, FAILED_OFFSET + threadId.toInt(), notification)
    }

    /** A scheduled message went late because the phone was off (or asleep beyond reach) at its time. */
    fun showSentLate(context: Context, threadId: Long, address: String, at: Long) {
        if (!allowed(context)) return
        val open = PendingIntent.getActivity(
            context, LATE_OFFSET + threadId.toInt(), ConversationActivity.intent(context, threadId, address),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val notification = NotificationCompat.Builder(context, CHANNEL_ALERTS)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(context.getString(R.string.sent_late_title))
            .setContentText(
                context.getString(R.string.sent_late_text, Contacts.displayName(context, address), com.naanumv.sms.util.Format.scheduleTime(context, at))
            )
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        post(context, LATE_OFFSET + threadId.toInt(), notification)
    }

    /** Why an MMS couldn't be sent or downloaded, in words the person can act on. */
    private fun mmsReason(context: Context, result: Int): String = context.getString(
        when (result) {
            SmsManager.MMS_ERROR_NO_DATA_NETWORK, MMS_ERROR_DATA_DISABLED -> R.string.mms_reason_data
            SmsManager.MMS_ERROR_INVALID_APN, SmsManager.MMS_ERROR_UNABLE_CONNECT_MMS,
            SmsManager.MMS_ERROR_HTTP_FAILURE, SmsManager.MMS_ERROR_CONFIGURATION_ERROR -> R.string.mms_reason_network
            else -> R.string.mms_reason_other
        }
    )

    fun showMmsFailed(context: Context, to: String, result: Int) {
        if (!allowed(context)) return
        val text = context.getString(R.string.mms_send_failed, to) + " " + mmsReason(context, result)
        val notification = NotificationCompat.Builder(context, CHANNEL_ALERTS)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(context.getString(R.string.not_sent_title))
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(openApp(context))
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_ERROR)
            .build()
        post(context, MMS_ID + 1, notification)
    }

    /** An MMS couldn't be downloaded: says why, with a Try again button. */
    fun showMmsDownloadFailed(context: Context, from: String?, location: String, subId: Int, result: Int) {
        if (!allowed(context)) return
        val who = from?.let { Contacts.displayName(context, it) } ?: context.getString(R.string.unknown_sender)
        val text = context.getString(R.string.mms_download_failed, who) + " " + mmsReason(context, result)
        val retry = Intent(context, NotificationActionReceiver::class.java)
            .setAction(NotificationActionReceiver.ACTION_RETRY_MMS)
            .putExtra(NotificationActionReceiver.EXTRA_LOCATION, location)
            .putExtra(NotificationActionReceiver.EXTRA_ADDRESS, from)
            .putExtra(NotificationActionReceiver.EXTRA_SUB, subId)
        val id = downloadNoticeId(location)
        val retryPending = PendingIntent.getBroadcast(
            context, id, retry, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val notification = NotificationCompat.Builder(context, CHANNEL_ALERTS)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(context.getString(R.string.mms_download_title))
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(openApp(context))
            .setAutoCancel(true)
            .addAction(
                NotificationCompat.Action.Builder(R.drawable.ic_notification, context.getString(R.string.try_again_short), retryPending)
                    .setShowsUserInterface(false).build()
            )
            .build()
        post(context, id, notification)
    }

    fun cancelId(context: Context, id: Int) = NotificationManagerCompat.from(context).cancel(id)

    fun downloadNoticeId(location: String) = MMS_ID + 2 + (location.hashCode() and 0xFFFF)

    private fun openApp(context: Context): PendingIntent = PendingIntent.getActivity(
        context, MMS_ID, Intent(context, MainActivity::class.java),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    )

    fun cancel(context: Context, threadId: Long) = cancel(context, listOf(threadId))

    /** Removes these chats' notifications, then recounts the app icon once. */
    fun cancel(context: Context, threadIds: Collection<Long>) {
        val notices = NotificationManagerCompat.from(context)
        threadIds.forEach { notices.cancel(it.toInt()) }
        BadgeSync.refreshAsync(context)
    }

    @Suppress("MissingPermission")
    private fun post(context: Context, id: Int, notification: android.app.Notification) {
        try {
            NotificationManagerCompat.from(context).notify(id, notification)
        } catch (e: SecurityException) {
            // Notifications are turned off.
        }
    }
}
