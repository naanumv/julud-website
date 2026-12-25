package com.naanumv.sms.util

import android.content.Context
import android.content.SharedPreferences
import androidx.preference.PreferenceManager

/** The app's few settings, shared with the Settings screen (same keys as res/xml/preferences.xml). */
object Prefs {
    const val KEY_DEFAULT_SIM = "default_sim"
    const val KEY_DELIVERY_REPORTS = "delivery_reports"
    const val KEY_VIBRATION = "vibration"
    private const val KEY_ASKED_DEFAULT = "asked_default_app"
    private const val THREAD_SIM_PREFIX = "thread_sim_"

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

    fun threadSim(context: Context, threadId: Long): Int =
        prefs(context).getInt(THREAD_SIM_PREFIX + threadId, -1)

    fun setThreadSim(context: Context, threadId: Long, subId: Int) {
        prefs(context).edit().putInt(THREAD_SIM_PREFIX + threadId, subId).apply()
    }

    /** True only the first time it is called, so the app asks once on its own to become the default SMS app. */
    fun firstDefaultAsk(context: Context): Boolean {
        val p = prefs(context)
        if (p.getBoolean(KEY_ASKED_DEFAULT, false)) return false
        p.edit().putBoolean(KEY_ASKED_DEFAULT, true).apply()
        return true
    }
}
