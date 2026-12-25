package com.naanumv.sms.notify

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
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
import com.naanumv.sms.util.TextTools

object Notifier {
    const val CHANNEL_MESSAGES = "messages"
    const val CHANNEL_ALERTS = "alerts"
    const val KEY_REPLY = "reply_text"
    private const val FAILED_OFFSET = 1_000_000
    private const val MMS_ID = 2_000_000

    fun createChannels(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_MESSAGES, context.getString(R.string.channel_messages), NotificationManager.IMPORTANCE_HIGH)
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
    fun showIncoming(context: Context, threadId: Long) {
        if (!allowed(context)) return
        val unread = SmsRepository.messages(context, threadId).filter { it.isIncoming && !it.read }.takeLast(6)
        if (unread.isEmpty()) {
            cancel(context, threadId)
            return
        }
        val address = unread.last().address
        val sender = Person.Builder()
            .setName(Contacts.displayName(context, address))
            .setKey(address)
            .build()
        val me = Person.Builder().setName(context.getString(R.string.you)).build()
        val style = NotificationCompat.MessagingStyle(me)
        unread.forEach { style.addMessage(it.body, it.date, sender) }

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

        val builder = NotificationCompat.Builder(context, CHANNEL_MESSAGES)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(ContextCompat.getColor(context, R.color.out_start))
            .setStyle(style)
            .setContentIntent(open)
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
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
        builder.addAction(reply).addAction(markRead)
        post(context, id, builder.build())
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

    fun showMmsNotice(context: Context) {
        if (!allowed(context)) return
        val open = PendingIntent.getActivity(
            context, MMS_ID, Intent(context, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val text = context.getString(R.string.mms_text)
        val notification = NotificationCompat.Builder(context, CHANNEL_ALERTS)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(context.getString(R.string.mms_title))
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        post(context, MMS_ID, notification)
    }

    fun cancel(context: Context, threadId: Long) {
        NotificationManagerCompat.from(context).cancel(threadId.toInt())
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
