package com.naanumv.sms.receive

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.naanumv.sms.notify.Notifier

/** This app does not download picture or group (MMS) messages; it tells the person one arrived. */
class MmsWapPushReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        Notifier.showMmsNotice(context)
    }
}
