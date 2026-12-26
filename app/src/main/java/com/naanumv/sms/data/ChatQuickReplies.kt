package com.naanumv.sms.data

import android.content.Context
import com.naanumv.sms.util.Recipients
import org.json.JSONArray

/** Quick replies that belong to one chat only, shown before the general list. Kept on the phone. */
object ChatQuickReplies {
    private fun prefs(context: Context) = context.getSharedPreferences("chat_quick_replies", Context.MODE_PRIVATE)

    private fun key(people: List<String>) = Recipients.groupKey(people)

    fun get(context: Context, people: List<String>): List<String> {
        if (people.isEmpty()) return emptyList()
        val raw = prefs(context).getString(key(people), null) ?: return emptyList()
        return try {
            JSONArray(raw).let { a -> (0 until a.length()).map { a.getString(it) } }
        } catch (e: Exception) {
            emptyList()
        }
    }

    fun set(context: Context, people: List<String>, replies: List<String>) {
        if (people.isEmpty()) return
        val clean = replies.map { it.trim() }.filter { it.isNotEmpty() }
        val edit = prefs(context).edit()
        if (clean.isEmpty()) edit.remove(key(people)) else edit.putString(key(people), JSONArray(clean).toString())
        edit.apply()
    }
}
