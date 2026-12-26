package com.naanumv.sms

import android.app.Application
import com.naanumv.sms.notify.Notifier
import com.naanumv.sms.notify.SoundLibrary

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        Notifier.createChannels(this)
        SoundLibrary.addOnce(this)
        com.naanumv.sms.update.UpdateJob.schedule(this)
        // Scheduled messages keep their alarm after the app is updated or its process restarts.
        com.naanumv.sms.send.ScheduledSender.reschedule(this)
    }
}
