package com.naanumv.sms

import android.app.Application
import com.naanumv.sms.notify.Notifier
import com.naanumv.sms.notify.SoundLibrary

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        registerActivityLifecycleCallbacks(object : ActivityLifecycleCallbacks {
            override fun onActivityStarted(activity: android.app.Activity) { started++ }
            override fun onActivityStopped(activity: android.app.Activity) { started-- }
            override fun onActivityCreated(activity: android.app.Activity, state: android.os.Bundle?) = Unit
            override fun onActivityResumed(activity: android.app.Activity) = Unit
            override fun onActivityPaused(activity: android.app.Activity) = Unit
            override fun onActivitySaveInstanceState(activity: android.app.Activity, state: android.os.Bundle) = Unit
            override fun onActivityDestroyed(activity: android.app.Activity) = Unit
        })
        Notifier.createChannels(this)
        SoundLibrary.addOnce(this)
        com.naanumv.sms.update.UpdateJob.schedule(this)
        // Scheduled messages keep their alarm after the app is updated or its process restarts.
        com.naanumv.sms.send.ScheduledSender.reschedule(this)
    }

    companion object {
        /** How many of the app's screens are on view; above 0 means the app is in front. */
        @Volatile
        var started = 0
            private set

        val inFront: Boolean get() = started > 0
    }
}
