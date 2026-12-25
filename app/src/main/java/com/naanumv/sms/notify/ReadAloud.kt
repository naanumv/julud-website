package com.naanumv.sms.notify

import android.app.NotificationManager
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.os.Bundle
import android.os.PowerManager
import android.speech.tts.TextToSpeech
import com.naanumv.sms.R
import com.naanumv.sms.util.Prefs

/**
 * Says a new message out loud with the phone's own speech voice, so it is heard even with
 * TalkBack off and the screen locked. Off unless turned on in Settings > Reading aloud.
 * Stays quiet when the phone is on silent or vibrate, Do Not Disturb is on, a call is going on,
 * or the chat is silent or off in Notifications.
 */
object ReadAloud {
    private var tts: TextToSpeech? = null
    private var ready = false
    private val waiting = ArrayList<String>()

    /** [sender] and the message [text]; [force] skips the checks, for the Try it button. */
    fun announce(context: Context, sender: String, text: String, force: Boolean = false) {
        val app = context.applicationContext
        if (!force && !shouldSpeak(app)) return
        val words = if (Prefs.readAloudMessage(app) && text.isNotBlank()) {
            app.getString(R.string.read_aloud_with_text, sender, text.take(MAX_CHARS))
        } else {
            app.getString(R.string.read_aloud_sender_only, sender)
        }
        speak(app, words)
    }

    private fun shouldSpeak(context: Context): Boolean {
        if (!Prefs.readAloud(context)) return false
        val audio = context.getSystemService(AudioManager::class.java) ?: return false
        if (audio.ringerMode != AudioManager.RINGER_MODE_NORMAL) return false
        if (audio.mode == AudioManager.MODE_IN_CALL || audio.mode == AudioManager.MODE_IN_COMMUNICATION) return false
        val notifications = context.getSystemService(NotificationManager::class.java)
        if (notifications != null && notifications.currentInterruptionFilter > NotificationManager.INTERRUPTION_FILTER_ALL) return false
        if (Prefs.readAloudScreenOffOnly(context)) {
            val power = context.getSystemService(PowerManager::class.java)
            if (power?.isInteractive == true) return false
        }
        return true
    }

    @Synchronized
    private fun speak(context: Context, words: String) {
        val engine = tts
        if (engine != null && ready) {
            say(engine, words)
            return
        }
        waiting.add(words)
        if (engine != null) return
        tts = TextToSpeech(context) { status ->
            synchronized(this) {
                val t = tts ?: return@synchronized
                if (status == TextToSpeech.SUCCESS) {
                    ready = true
                    t.setAudioAttributes(
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                            .build()
                    )
                    waiting.forEach { say(t, it) }
                } else {
                    t.shutdown()
                    tts = null
                }
                waiting.clear()
            }
        }
    }

    private fun say(engine: TextToSpeech, words: String) {
        engine.speak(words, TextToSpeech.QUEUE_ADD, Bundle(), "mv-" + System.nanoTime())
    }

    private const val MAX_CHARS = 400
}
