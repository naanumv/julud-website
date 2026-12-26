package com.naanumv.sms.data

import android.content.Context

/**
 * Archived chats: hidden from the main list, never deleted. Each remembers the time of its newest
 * message when it was archived; a newer message (sent or received) brings the chat back by itself.
 */
object Archive {
    private fun prefs(context: Context) = context.getSharedPreferences("archived", Context.MODE_PRIVATE)

    /** Which of these chats (thread id to newest message time) are archived; drops those with newer messages. */
    fun archived(context: Context, newest: Map<Long, Long>): Set<Long> {
        val stored = prefs(context).all
        val edit = prefs(context).edit()
        val result = HashSet<Long>()
        stored.forEach { (key, value) ->
            val id = key.toLongOrNull() ?: return@forEach
            val at = value as? Long ?: return@forEach
            val date = newest[id]
            when {
                date == null -> Unit // Not in this list (deleted, or not read yet): leave it.
                date > at -> edit.remove(key)
                else -> result.add(id)
            }
        }
        edit.apply()
        return result
    }

    fun set(context: Context, chats: Map<Long, Long>, archive: Boolean) {
        val edit = prefs(context).edit()
        chats.forEach { (id, date) -> if (archive) edit.putLong(id.toString(), date) else edit.remove(id.toString()) }
        edit.apply()
    }
}
