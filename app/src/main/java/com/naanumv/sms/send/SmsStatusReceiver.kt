package com.naanumv.sms.send

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Telephony.Sms
import android.telephony.SmsMessage
import com.naanumv.sms.data.SmsRepository
import com.naanumv.sms.notify.Notifier
import com.naanumv.sms.ui.ConversationActivity
import com.naanumv.sms.util.Feedback

/** Hears from the phone when each SMS part was sent, and when the delivery report came back. */
class SmsStatusReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val uri = intent.getStringExtra(SmsSender.EXTRA_URI)?.let(Uri::parse)
        val address = intent.getStringExtra(SmsSender.EXTRA_ADDRESS).orEmpty()
        val part = intent.getIntExtra(SmsSender.EXTRA_PART, 0)
        val parts = intent.getIntExtra(SmsSender.EXTRA_PARTS, 1)
        val isLast = part == parts - 1
        val result = resultCode
        val pdu = intent.getByteArrayExtra("pdu")
        val format = intent.getStringExtra("format")
        val pending = goAsync()
        Thread {
            try {
                when (intent.action) {
                    SmsSender.ACTION_SENT -> onSent(context, uri, address, isLast, result == Activity.RESULT_OK)
                    SmsSender.ACTION_DELIVERED -> onDelivered(context, uri, address, isLast, pdu, format)
                }
            } finally {
                pending.finish()
            }
        }.start()
    }

    private fun onSent(context: Context, uri: Uri?, address: String, isLast: Boolean, ok: Boolean) {
        if (!ok) {
            uri?.let { SmsRepository.setType(context, it, Sms.MESSAGE_TYPE_FAILED) }
            Feedback.vibrate(context, Feedback.Kind.FAILED)
            val thread = SmsRepository.threadIdFor(context, address)
            if (ConversationActivity.visibleThreadId != thread) Notifier.showFailed(context, thread, address)
            return
        }
        if (!isLast) return
        if (uri != null && SmsRepository.typeOf(context, uri) != Sms.MESSAGE_TYPE_FAILED) {
            SmsRepository.setType(context, uri, Sms.MESSAGE_TYPE_SENT)
        }
        Feedback.vibrate(context, Feedback.Kind.SENT)
    }

    private fun onDelivered(context: Context, uri: Uri?, address: String?, isLast: Boolean, pdu: ByteArray?, format: String?) {
        if (uri == null || pdu == null) return
        val tpStatus = SmsMessage.createFromPdu(pdu, format)?.status ?: return
        // TP-Status: below 0x20 delivered, 0x20 to 0x3F still trying, 0x40 and up failed.
        val status = when {
            tpStatus >= 0x40 -> Sms.STATUS_FAILED
            tpStatus >= 0x20 -> Sms.STATUS_PENDING
            else -> Sms.STATUS_COMPLETE
        }
        if (status == Sms.STATUS_FAILED) {
            SmsRepository.setStatus(context, uri, Sms.STATUS_FAILED)
        } else if (isLast) {
            val before = SmsRepository.statusOf(context, uri)
            if (before == Sms.STATUS_FAILED) return
            SmsRepository.setStatus(context, uri, status)
            if (status == Sms.STATUS_COMPLETE && before != Sms.STATUS_COMPLETE) delivered(context, address)
        }
    }

    /** A soft buzz and a short "Delivered to Ali" on screen (TalkBack reads it), only while MV SMS is in front. */
    private fun delivered(context: Context, address: String?) {
        Feedback.vibrate(context, Feedback.Kind.DELIVERED)
        if (!com.naanumv.sms.App.inFront || address.isNullOrBlank()) return
        com.naanumv.sms.util.InAppSounds.delivered(context)
        val name = com.naanumv.sms.data.Contacts.displayName(context, address)
        android.os.Handler(android.os.Looper.getMainLooper()).post {
            android.widget.Toast.makeText(context.applicationContext, context.getString(com.naanumv.sms.R.string.delivered_to, name), android.widget.Toast.LENGTH_SHORT).show()
        }
    }
}
