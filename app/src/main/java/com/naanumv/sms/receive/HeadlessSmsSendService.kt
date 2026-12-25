package com.naanumv.sms.receive

import android.app.Service
import android.content.Intent
import android.os.IBinder
import com.naanumv.sms.data.Sims
import com.naanumv.sms.send.SmsSender
import com.naanumv.sms.util.Recipients

/** Sends the quick reply chosen when turning down a call ("Can't talk now"). */
class HeadlessSmsSendService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val text = intent?.getStringExtra(Intent.EXTRA_TEXT)
        val recipients = intent?.data?.let { Recipients.fromUri(it) }.orEmpty()
        if (text.isNullOrBlank() || recipients.isEmpty()) {
            stopSelf(startId)
            return START_NOT_STICKY
        }
        Thread {
            SmsSender.send(this, recipients, text, Sims.defaultSim(this))
            stopSelf(startId)
        }.start()
        return START_NOT_STICKY
    }
}
