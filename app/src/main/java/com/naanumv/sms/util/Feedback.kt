package com.naanumv.sms.util

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

/** Optional vibration feedback (Notifications > Vibration feedback). */
object Feedback {
    enum class Kind { SENT, DELIVERED, FAILED, RECEIVED }

    fun vibrate(context: Context, kind: Kind) {
        if (!Prefs.vibration(context)) return
        val vibrator: Vibrator? = if (Build.VERSION.SDK_INT >= 31) {
            context.getSystemService(VibratorManager::class.java)?.defaultVibrator
        } else {
            context.getSystemService(Vibrator::class.java)
        }
        if (vibrator == null || !vibrator.hasVibrator()) return
        val effect = when (kind) {
            Kind.SENT -> VibrationEffect.createOneShot(45, VibrationEffect.DEFAULT_AMPLITUDE)
            Kind.DELIVERED -> VibrationEffect.createWaveform(longArrayOf(0, 25, 60, 25), -1)
            Kind.RECEIVED -> VibrationEffect.createWaveform(longArrayOf(0, 60, 70, 60), -1)
            Kind.FAILED -> VibrationEffect.createWaveform(longArrayOf(0, 140, 90, 140, 90, 140), -1)
        }
        vibrator.vibrate(effect)
    }
}
