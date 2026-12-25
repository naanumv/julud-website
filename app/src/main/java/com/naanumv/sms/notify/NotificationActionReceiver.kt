package com.naanumv.sms.notify

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.RemoteInput
import com.naanumv.sms.data.Sims
import com.naanumv.sms.data.SmsRepository
import com.naanumv.sms.send.SmsSender

/** Reply and Mark as read, straight from a message notification. */
class NotificationActionReceiver : BroadcastReceiver() {
    companion object {
        const val ACTION_REPLY = "com.naanumv.sms.REPLY"
        const val ACTION_MARK_READ = "com.naanumv.sms.MARK_READ"
        const val EXTRA_THREAD = "thread_id"
        const val EXTRA_ADDRESS = "address"
    }

    override fun onReceive(context: Context, intent: Intent) {
        val threadId = intent.getLongExtra(EXTRA_THREAD, -1)
        if (threadId < 0) return
        val reply = RemoteInput.getResultsFromIntent(intent)?.getCharSequence(Notifier.KEY_REPLY)?.toString()
        val address = intent.getStringExtra(EXTRA_ADDRESS)
        val pending = goAsync()
        Thread {
            try {
                if (intent.action == ACTION_REPLY && !reply.isNullOrBlank() && !address.isNullOrBlank()) {
                    SmsSender.send(context, listOf(address), reply, Sims.forThread(context, threadId))
                }
                SmsRepository.markThreadRead(context, threadId)
                Notifier.cancel(context, threadId)
            } finally {
                pending.finish()
            }
        }.start()
    }
}
