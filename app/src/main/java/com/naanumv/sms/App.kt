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
        // Each start-up step runs on its own: one that a phone refuses never stops MV SMS opening.
        safely { Notifier.createChannels(this) }
        safely { SoundLibrary.addOnce(this) }
        safely { com.naanumv.sms.update.UpdateJob.schedule(this) }
        // Scheduled messages keep their alarm after the app is updated or its process restarts.
        safely { com.naanumv.sms.send.ScheduledSender.reschedule(this) }
        // Contact names are remembered while the app runs and forgotten only when the phone's contacts change, not
        // looked up again on every opening (users, 2027-01-02: the chat list was slow to open).
        safely {
            contentResolver.registerContentObserver(android.provider.ContactsContract.Contacts.CONTENT_URI, true,
                object : android.database.ContentObserver(android.os.Handler(android.os.Looper.getMainLooper())) {
                    override fun onChange(selfChange: Boolean) = com.naanumv.sms.data.Contacts.clear()
                })
        }
    }

    private inline fun safely(step: () -> Unit) {
        try {
            step()
        } catch (e: Exception) {
            android.util.Log.w("MvSms", "Start-up step skipped", e)
        }
    }

    companion object {
        /** How many of the app's screens are on view; above 0 means the app is in front. */
        @Volatile
        var started = 0
            private set

        val inFront: Boolean get() = started > 0
    }
}
