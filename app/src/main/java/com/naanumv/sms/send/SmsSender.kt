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
object SmsSender {
    const val ACTION_SENT = "com.naanumv.sms.SENT"
    const val ACTION_DELIVERED = "com.naanumv.sms.DELIVERED"
    const val EXTRA_URI = "uri"
    const val EXTRA_ADDRESS = "address"
    const val EXTRA_PART = "part"
    const val EXTRA_PARTS = "parts"

    private val requestCodes = AtomicInteger((System.currentTimeMillis() and 0xFFFFF).toInt())

    /**
     * Sends [body] to each address as its own SMS, from SIM [subId].
     * Runs on a background thread. Returns how many addresses it was handed over for.
     */
    fun send(context: Context, addresses: List<String>, body: String, subId: Int): Int {
        val app = context.applicationContext
        val manager = try {
            Sims.smsManager(app, subId)
        } catch (e: Exception) {
            return 0
        } ?: return 0
        val parts = manager.divideMessage(body)
        val saveHere = DefaultSms.isDefault(app)
        val reports = Prefs.deliveryReports(app)
        var handed = 0
        for (address in addresses.distinct()) {
            // As the default SMS app, this app must save its own sent messages.
            val uri = if (saveHere) SmsRepository.insertOutgoing(app, address, body, subId) else null
            try {
                val sent = ArrayList<PendingIntent>()
                val delivered = ArrayList<PendingIntent>()
                for (i in parts.indices) {
                    sent.add(statusIntent(app, ACTION_SENT, uri, address, i, parts.size))
                    if (reports) delivered.add(statusIntent(app, ACTION_DELIVERED, uri, address, i, parts.size))
                }
                manager.sendMultipartTextMessage(address, null, parts, sent, if (reports) delivered else null)
                handed++
            } catch (e: Exception) {
                uri?.let { SmsRepository.setType(app, it, Sms.MESSAGE_TYPE_FAILED) }
            }
        }
        return handed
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
