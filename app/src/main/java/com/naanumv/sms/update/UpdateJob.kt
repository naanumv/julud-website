package com.naanumv.sms.update

import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.naanumv.sms.R
import com.naanumv.sms.notify.Notifier
import com.naanumv.sms.ui.UpdateActivity
import com.naanumv.sms.util.Prefs

/**
 * Looks for a released update about once a day, only when the phone is online and the battery
 * isn't low. If one is found, a notification says so; nothing is downloaded until the person asks.
 */
class UpdateJob : JobService() {
    companion object {
        private const val JOB_ID = 4201
        private const val NOTICE_ID = 3_000_000

        /**
         * Starts or stops the daily check to match Settings > Updates. Called each time the app
         * starts (also when a message arrives), so it carries on after a restart without needing
         * permission to start at boot.
         */
        fun schedule(context: Context) {
            val scheduler = context.getSystemService(JobScheduler::class.java) ?: return
            if (!Prefs.autoUpdateCheck(context)) {
                scheduler.cancel(JOB_ID)
                return
            }
            if (scheduler.getPendingJob(JOB_ID) != null) return
            // A phone that refuses the job must never stop the app from opening; Check now still works.
            try {
                scheduler.schedule(
                    JobInfo.Builder(JOB_ID, ComponentName(context, UpdateJob::class.java))
                        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                        .setRequiresBatteryNotLow(true)
                        .setPeriodic(24L * 60 * 60 * 1000)
                        .build()
                )
            } catch (e: Exception) {
                android.util.Log.w("MvSms", "Daily update check not scheduled", e)
            }
        }
    }

    override fun onStartJob(params: JobParameters): Boolean {
        Thread {
            try {
                Updates.newer(this)?.let { release ->
                    if (Prefs.updateNotified(this) != release.versionCode) {
                        notify(release)
                        Prefs.setUpdateNotified(this, release.versionCode)
                    }
                }
            } catch (e: Exception) {
                // Offline or GitHub didn't answer: try again next time.
            } finally {
                jobFinished(params, false)
            }
        }.start()
        return true
    }

    override fun onStopJob(params: JobParameters): Boolean = true

    @Suppress("MissingPermission")
    private fun notify(release: Updates.Release) {
        val open = PendingIntent.getActivity(
            this, NOTICE_ID, Intent(this, UpdateActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val notification = NotificationCompat.Builder(this, Notifier.CHANNEL_UPDATES)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(getString(R.string.update_available_title))
            .setContentText(getString(R.string.update_available_text, release.versionName))
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        try {
            NotificationManagerCompat.from(this).notify(NOTICE_ID, notification)
        } catch (e: SecurityException) {
            // Notifications are off; the update still shows in Settings > Updates.
        }
    }
}
