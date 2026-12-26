package com.naanumv.sms.data

import android.content.Context

/**
 * Unsent text left in a chat's text box, kept on the phone (survives closing the app and restarting
 * the phone) until it is sent or the box is emptied. Drafts never appear as messages.
 */
object Drafts {
    private fun prefs(context: Context) = context.getSharedPreferences("drafts", Context.MODE_PRIVATE)

    fun get(context: Context, threadId: Long): String? =
        prefs(context).getString(threadId.toString(), null)?.takeIf { it.isNotBlank() }

    fun all(context: Context): Map<Long, String> =
        prefs(context).all.mapNotNull { (k, v) -> k.toLongOrNull()?.let { id -> (v as? String)?.takeIf { it.isNotBlank() }?.let { id to it } } }.toMap()

    /** Saves [text] for the chat; blank text removes the draft. */
    fun set(context: Context, threadId: Long, text: String) {
        if (threadId < 0) return
        val edit = prefs(context).edit()
        if (text.isBlank()) edit.remove(threadId.toString()) else edit.putString(threadId.toString(), text)
        edit.apply()
    }
}
