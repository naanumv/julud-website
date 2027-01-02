package com.naanumv.sms.util

import android.content.Context

/**
 * When a message's Copy code button shows (users, 2027-01-02: a button under every old code was annoying).
 * A code is useful for a short time: the button shows for 15 minutes after the message came, and once
 * the code is copied, for 5 more minutes from then, in case it is needed again.
 */
object CodeButton {
    const val FRESH_MS = 15 * 60_000L
    const val AFTER_COPY_MS = 5 * 60_000L
    private const val FILE = "copied_codes"

    /** [copiedAt]: when this code was copied, or null. */
    fun shows(messageDate: Long, copiedAt: Long?, now: Long): Boolean =
        if (copiedAt != null) now - copiedAt < AFTER_COPY_MS else now - messageDate < FRESH_MS

    fun shows(context: Context, threadId: Long, messageDate: Long, now: Long = System.currentTimeMillis()): Boolean =
        shows(messageDate, copiedAt(context, threadId, messageDate), now)

    fun copied(context: Context, threadId: Long, messageDate: Long, now: Long = System.currentTimeMillis()) {
        val prefs = context.getSharedPreferences(FILE, Context.MODE_PRIVATE)
        prefs.edit().apply {
            // Copies older than an hour no longer matter to any button.
            prefs.all.forEach { (k, v) -> if (v is Long && now - v > 60 * 60_000L) remove(k) }
            putLong(key(threadId, messageDate), now)
        }.apply()
    }

    private fun copiedAt(context: Context, threadId: Long, messageDate: Long): Long? =
        context.getSharedPreferences(FILE, Context.MODE_PRIVATE).let { p ->
            key(threadId, messageDate).let { k -> if (p.contains(k)) p.getLong(k, 0L) else null }
        }

    private fun key(threadId: Long, messageDate: Long) = "$threadId:$messageDate"
}
