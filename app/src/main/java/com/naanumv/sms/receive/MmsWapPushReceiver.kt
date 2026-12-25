package com.naanumv.sms.receive

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import com.naanumv.sms.data.Sims
import com.naanumv.sms.mms.MmsTransport
import com.naanumv.sms.mms.Pdu

/** The network says an MMS is waiting: download it straight away. */
class MmsWapPushReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.WAP_PUSH_DELIVER_ACTION) return
        val data = intent.getByteArrayExtra("data") ?: return
        val notice = try {
            Pdu.parse(data)
        } catch (e: Exception) {
            return
        }
        // 0x82 is m-notification-ind: a message waiting to be downloaded.
        if (notice.messageType != 0x82) return
        val location = notice.contentLocation ?: return
        val subId = intent.getIntExtra(
            "android.telephony.extra.SUBSCRIPTION_INDEX",
            intent.getIntExtra("subscription", Sims.NONE)
        )
        // Networks sometimes send the same notice twice; download each message once.
        if (!firstTime(context, location)) return
        MmsTransport.download(context, location, notice.from, subId)
    }

    @Synchronized
    private fun firstTime(context: Context, location: String): Boolean {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val seen = prefs.getString(KEY_SEEN, "").orEmpty().split('\n').filter { it.isNotEmpty() }
        if (location in seen) return false
        prefs.edit().putString(KEY_SEEN, (seen + location).takeLast(MAX_SEEN).joinToString("\n")).apply()
        return true
    }

    private companion object {
        const val PREFS = "mms_notices"
        const val KEY_SEEN = "seen"
        const val MAX_SEEN = 50
    }
}
