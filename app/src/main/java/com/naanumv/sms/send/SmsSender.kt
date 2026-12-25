package com.naanumv.sms.send

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Telephony.Sms
import com.naanumv.sms.data.SmsRepository
import com.naanumv.sms.data.Sims
import com.naanumv.sms.ui.DefaultSms
import com.naanumv.sms.util.Prefs
import java.util.concurrent.atomic.AtomicInteger

/**
 * Sends text as ordinary SMS. A long text is split into parts and sent as one joined
 * ("multipart") SMS, the way older Nokia phones do. It is never turned into MMS.
 */
/** One SMS handed to the phone: who it went to, and where it is saved. */
data class SentMessage(val address: String, val uri: Uri?, val subId: Int = Sims.NONE)

object SmsSender {
    const val ACTION_SENT = "com.naanumv.sms.SENT"
    const val ACTION_DELIVERED = "com.naanumv.sms.DELIVERED"
    const val EXTRA_URI = "uri"
    const val EXTRA_ADDRESS = "address"
    const val EXTRA_PART = "part"
    const val EXTRA_PARTS = "parts"

    private val requestCodes = AtomicInteger((System.currentTimeMillis() and 0xFFFFF).toInt())

    /**
     * Sends [body] to each address as its own SMS, from SIM [subId], or from each person's saved SIM
     * when it is [Sims.EACH_PERSON]. Runs on a background thread. Returns each address with its saved
     * message (null when the phone saved it, or it failed at once) and the SIM it went from.
     */
    fun send(context: Context, addresses: List<String>, body: String, subId: Int): List<SentMessage> {
        val app = context.applicationContext
        val sims = Sims.active(app)
        val managers = HashMap<Int, android.telephony.SmsManager?>()
        val saveHere = DefaultSms.isDefault(app)
        val reports = Prefs.deliveryReports(app)
        val results = ArrayList<SentMessage>()
        for (address in addresses.distinct()) {
            val sim = Sims.resolve(app, address, subId, sims)
            val manager = managers.getOrPut(sim) {
                try {
                    Sims.smsManager(app, sim)
                } catch (e: Exception) {
                    null
                }
            } ?: continue
            val parts = manager.divideMessage(body)
            // As the default SMS app, this app must save its own sent messages.
            val uri = if (saveHere) SmsRepository.insertOutgoing(app, address, body, sim) else null
            try {
                val sent = ArrayList<PendingIntent>()
                val delivered = ArrayList<PendingIntent>()
                for (i in parts.indices) {
                    sent.add(statusIntent(app, ACTION_SENT, uri, address, i, parts.size))
                    if (reports) delivered.add(statusIntent(app, ACTION_DELIVERED, uri, address, i, parts.size))
                }
                manager.sendMultipartTextMessage(address, null, parts, sent, if (reports) delivered else null)
            } catch (e: Exception) {
                // The phone refused it outright: mark it Not sent and say so, never fail quietly.
                uri?.let { SmsRepository.setType(app, it, Sms.MESSAGE_TYPE_FAILED) }
                com.naanumv.sms.notify.Notifier.showFailed(app, SmsRepository.threadIdFor(app, address), address)
            }
            results.add(SentMessage(address, uri, sim))
        }
        return results
    }

    private fun statusIntent(
        context: Context,
        action: String,
        uri: Uri?,
        address: String,
        part: Int,
        parts: Int,
    ): PendingIntent {
        val intent = Intent(context, SmsStatusReceiver::class.java)
            .setAction(action)
            .putExtra(EXTRA_URI, uri?.toString())
            .putExtra(EXTRA_ADDRESS, address)
            .putExtra(EXTRA_PART, part)
            .putExtra(EXTRA_PARTS, parts)
        // Mutable, so the phone can add the delivery report to it.
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or
            (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
        return PendingIntent.getBroadcast(context, requestCodes.incrementAndGet(), intent, flags)
    }
}
