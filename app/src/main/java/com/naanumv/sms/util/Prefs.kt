package com.naanumv.sms.util

import android.content.Context
import android.content.SharedPreferences
import androidx.preference.PreferenceManager

/** The app's settings, shared with the Settings screen (same keys as res/xml/preferences.xml). */
object Prefs {
    const val KEY_DEFAULT_SIM = "default_sim"
    const val KEY_DELIVERY_REPORTS = "delivery_reports"
    const val KEY_VIBRATION = "vibration"
    const val KEY_IN_APP_SOUNDS = "in_app_sounds"
    const val KEY_TEXT_SIZE = "text_size"
    const val KEY_HIGH_CONTRAST = "high_contrast"
    const val KEY_QUICK_REPLIES = "quick_replies"
    const val KEY_SPAM_ENABLED = "spam_enabled"
    const val KEY_AUTO_UPDATE = "auto_update_check"
    private const val KEY_UPDATE_NOTIFIED = "update_notified_code"
    const val KEY_READ_ALOUD = "read_aloud"
    const val KEY_READ_ALOUD_CONTENT = "read_aloud_content"
    const val KEY_READ_ALOUD_WHEN = "read_aloud_when"
    private const val KEY_ASKED_DEFAULT = "asked_default_app"
    private const val KEY_WELCOME_SEEN = "welcome_seen"
    private const val KEY_PINNED = "pinned_threads"
    private const val PERSON_SIM_PREFIX = "person_sim_"

    /** Value of [KEY_DEFAULT_SIM] meaning "use the phone's own default SIM". */
    const val SIM_PHONE_DEFAULT = "-1"

    private fun prefs(context: Context): SharedPreferences =
        PreferenceManager.getDefaultSharedPreferences(context)

    fun defaultSim(context: Context): Int =
        prefs(context).getString(KEY_DEFAULT_SIM, SIM_PHONE_DEFAULT)?.toIntOrNull() ?: -1

    fun deliveryReports(context: Context): Boolean =
        prefs(context).getBoolean(KEY_DELIVERY_REPORTS, true)

    fun vibration(context: Context): Boolean =
        prefs(context).getBoolean(KEY_VIBRATION, true)

    fun setVibration(context: Context, on: Boolean) = prefs(context).edit().putBoolean(KEY_VIBRATION, on).apply()

    /** Notifications > Sounds in the app (Drift on send, Lift in the open chat). On by default. */
    fun inAppSounds(context: Context): Boolean = prefs(context).getBoolean(KEY_IN_APP_SOUNDS, true)

    fun setInAppSounds(context: Context, on: Boolean) = prefs(context).edit().putBoolean(KEY_IN_APP_SOUNDS, on).apply()

    /** Settings > Updates: look for a released update about once a day. On by default. */
    fun autoUpdateCheck(context: Context): Boolean = prefs(context).getBoolean(KEY_AUTO_UPDATE, true)

    /** The release already announced, so the same update isn't notified twice. */
    fun updateNotified(context: Context): Long = prefs(context).getLong(KEY_UPDATE_NOTIFIED, 0L)

    fun setUpdateNotified(context: Context, code: Long) {
        prefs(context).edit().putLong(KEY_UPDATE_NOTIFIED, code).apply()
    }

    /** Settings > Spam and blocked. On by default; it only acts on chats the person moved to Spam. */
    fun spamEnabled(context: Context): Boolean = prefs(context).getBoolean(KEY_SPAM_ENABLED, true)

    /** Settings > Reading aloud. Off unless the person turns it on. */
    fun readAloud(context: Context): Boolean = prefs(context).getBoolean(KEY_READ_ALOUD, false)

    /** True to say the message as well as who sent it. */
    fun readAloudMessage(context: Context): Boolean =
        prefs(context).getString(KEY_READ_ALOUD_CONTENT, "sender") == "message"

    fun readAloudScreenOffOnly(context: Context): Boolean =
        prefs(context).getString(KEY_READ_ALOUD_WHEN, "always") == "screen_off"

    fun highContrast(context: Context): Boolean =
        prefs(context).getBoolean(KEY_HIGH_CONTRAST, false)

    /** Message text size in sp (Settings > Message text size). */
    fun textSize(context: Context): Float =
        prefs(context).getString(KEY_TEXT_SIZE, "16")?.toFloatOrNull() ?: 16f

    fun quickReplies(context: Context, fallback: String): List<String> =
        (prefs(context).getString(KEY_QUICK_REPLIES, null) ?: fallback)
            .lines().map { it.trim() }.filter { it.isNotEmpty() }

    /** The SIM saved for one person or sender, or -1 when none is saved. */
    fun personSim(context: Context, address: String): Int =
        prefs(context).getInt(PERSON_SIM_PREFIX + Recipients.key(address), -1)

    /** Saves the SIM for a person; -1 removes it, so the default SIM is used again. */
    fun setPersonSim(context: Context, address: String, subId: Int) {
        val edit = prefs(context).edit()
        if (subId < 0) edit.remove(PERSON_SIM_PREFIX + Recipients.key(address))
        else edit.putInt(PERSON_SIM_PREFIX + Recipients.key(address), subId)
        edit.apply()
    }

    fun pinned(context: Context): Set<Long> =
        prefs(context).getStringSet(KEY_PINNED, emptySet()).orEmpty().mapNotNull { it.toLongOrNull() }.toSet()

    fun setPinned(context: Context, threadId: Long, pin: Boolean) {
        val now = pinned(context).toMutableSet()
        if (pin) now.add(threadId) else now.remove(threadId)
        prefs(context).edit().putStringSet(KEY_PINNED, now.map { it.toString() }.toSet()).apply()
    }

    fun welcomeSeen(context: Context): Boolean = prefs(context).getBoolean(KEY_WELCOME_SEEN, false)

    fun setWelcomeSeen(context: Context) {
        prefs(context).edit().putBoolean(KEY_WELCOME_SEEN, true).apply()
    }

    /** True only the first time it is called, so the app asks once on its own to become the default SMS app. */
    fun firstDefaultAsk(context: Context): Boolean {
        val p = prefs(context)
        if (p.getBoolean(KEY_ASKED_DEFAULT, false)) return false
        p.edit().putBoolean(KEY_ASKED_DEFAULT, true).apply()
        return true
    }
}
