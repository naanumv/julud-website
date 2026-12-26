package com.naanumv.sms.util

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import com.naanumv.sms.R
import com.naanumv.sms.notify.ChatAlerts

/**
 * The short sounds inside the app: Drift when a message is sent, Dewdrop when it is delivered (while
 * the app is in front), Lift when a message arrives in
 * the chat that is open (then no notification and no notification sound plays, so a message never
 * makes two sounds). Quiet when the phone is on silent or vibrate, the chat is set to Silent or Off, or
 * Notifications > Sounds in the app is off.
 */
object InAppSounds {
    fun sent(context: Context) = play(context, R.raw.sound_sent)

    /** Dewdrop, when a message's delivery report comes back while the app is in front. */
    fun delivered(context: Context) = play(context, R.raw.sound_delivered)

    fun arrivedInOpenChat(context: Context, people: List<String>) {
        val mode = ChatAlerts.find(context, people)?.mode
        if (mode == ChatAlerts.Mode.SILENT || mode == ChatAlerts.Mode.OFF) return
        play(context, R.raw.sound_in_chat)
    }

    private fun play(context: Context, sound: Int) {
        val app = context.applicationContext
        if (!Prefs.inAppSounds(app)) return
        val audio = app.getSystemService(AudioManager::class.java) ?: return
        if (audio.ringerMode != AudioManager.RINGER_MODE_NORMAL) return
        val attributes = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()
        val player = MediaPlayer.create(app, sound, attributes, audio.generateAudioSessionId()) ?: return
        player.setOnCompletionListener { it.release() }
        player.start()
    }
}
