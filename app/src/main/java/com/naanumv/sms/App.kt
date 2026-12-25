package com.naanumv.sms

import android.app.Application
import com.naanumv.sms.notify.Notifier

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        Notifier.createChannels(this)
    }
}
