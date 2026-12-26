package com.naanumv.sms.notify

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.RemoteInput
import com.naanumv.sms.data.Sims
import com.naanumv.sms.data.SmsRepository
import com.naanumv.sms.send.SmsSender
import com.naanumv.sms.R
import com.naanumv.sms.mms.MmsTransport
import com.naanumv.sms.ui.MessageActions

/** Reply and Mark as read, straight from a message notification. */
class NotificationActionReceiver : BroadcastReceiver() {
    companion object {
        const val ACTION_REPLY = "com.naanumv.sms.REPLY"
        const val ACTION_MARK_READ = "com.naanumv.sms.MARK_READ"
        const val ACTION_COPY_CODE = "com.naanumv.sms.COPY_CODE"
        const val ACTION_BADGE = "com.naanumv.sms.BADGE"
        const val EXTRA_CODE = "code"
        const val ACTION_RETRY_MMS = "com.naanumv.sms.RETRY_MMS"
        const val EXTRA_LOCATION = "location"
        const val EXTRA_SUB = "sub"
        const val EXTRA_THREAD = "thread_id"
        const val EXTRA_ADDRESS = "address"
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == ACTION_RETRY_MMS) {
            val location = intent.getStringExtra(EXTRA_LOCATION) ?: return
            Notifier.cancelId(context, Notifier.downloadNoticeId(location))
            MmsTransport.download(context, location, intent.getStringExtra(EXTRA_ADDRESS), intent.getIntExtra(EXTRA_SUB, -1))
            return
        }
        val threadId = intent.getLongExtra(EXTRA_THREAD, -1)
        if (threadId < 0) return
        if (intent.action == ACTION_BADGE) {
            BadgeSync.refreshAsync(context)
            return
        }
        if (intent.action == ACTION_COPY_CODE) {
            val code = intent.getStringExtra(EXTRA_CODE) ?: return
            MessageActions.copyCode(context, code)
            return
        }
        val reply = RemoteInput.getResultsFromIntent(intent)?.getCharSequence(Notifier.KEY_REPLY)?.toString()
        val address = intent.getStringExtra(EXTRA_ADDRESS)
        val pending = goAsync()
        Thread {
            try {
                if (intent.action == ACTION_REPLY && !reply.isNullOrBlank() && !address.isNullOrBlank()) {
                    SmsSender.send(context, listOf(address), reply, Sims.forPerson(context, address))
                }
                SmsRepository.markThreadRead(context, threadId)
                Notifier.cancel(context, threadId)
            } finally {
                pending.finish()
            }
        }.start()
    }
}
