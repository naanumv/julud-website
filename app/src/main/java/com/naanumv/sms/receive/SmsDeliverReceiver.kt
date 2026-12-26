package com.naanumv.sms.receive

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import com.naanumv.sms.data.Sims
import com.naanumv.sms.data.SmsRepository
import com.naanumv.sms.notify.Notifier
import com.naanumv.sms.ui.ConversationActivity
import com.naanumv.sms.util.Feedback

/** Saves each incoming SMS (the parts of a long SMS arrive together and are joined) and tells the person. */
class SmsDeliverReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_DELIVER_ACTION) return
        val parts = Telephony.Sms.Intents.getMessagesFromIntent(intent)?.filterNotNull().orEmpty()
        // A delivery report is not a message; some phones pass it here, and it must not show as one.
        if (parts.isEmpty() || parts.all { it.isStatusReportMessage }) return
        val first = parts[0]
        val address = first.displayOriginatingAddress ?: first.originatingAddress.orEmpty()
        val body = parts.joinToString("") { it.displayMessageBody ?: it.messageBody.orEmpty() }
        val sentAt = first.timestampMillis
        val subId = intent.getIntExtra(
            "android.telephony.extra.SUBSCRIPTION_INDEX",
            intent.getIntExtra("subscription", Sims.NONE)
        )
        val pending = goAsync()
        Thread {
            try {
                // Saved once; if the phone's message store is busy (just after a restart), try again shortly.
                if (SmsRepository.insertIncoming(context, address, body, sentAt, subId) == null) {
                    Thread.sleep(RETRY_MS)
                    SmsRepository.insertIncoming(context, address, body, sentAt, subId)
                }
                val thread = SmsRepository.threadIdFor(context, address)
                if (ConversationActivity.visibleThreadId == thread) {
                    // The conversation is on screen: it reads the message out itself, with the in-chat
                    // sound instead of a notification, so the message makes one sound only.
                    Feedback.vibrate(context, Feedback.Kind.RECEIVED)
                    com.naanumv.sms.util.InAppSounds.arrivedInOpenChat(context, listOf(address))
                } else {
                    Notifier.showIncoming(context, thread, announce = true)
                }
            } finally {
                pending.finish()
            }
        }.start()
    }

    private companion object {
        const val RETRY_MS = 600L
    }
}
