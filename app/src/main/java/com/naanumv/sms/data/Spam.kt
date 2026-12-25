package com.naanumv.sms.data

import android.content.Context
import com.naanumv.sms.util.Prefs
import com.naanumv.sms.util.Recipients
import org.json.JSONArray
import org.json.JSONObject

/**
 * Spam and blocked numbers, only ever chosen by the person: nothing is filtered on its own and
 * nothing is deleted. Messages from these chats are still received and saved; they just wait in
 * the Spam filter without notifications. Turning Spam off in Settings shows them all as normal.
 */
object Spam {
    data class Entry(val key: String, val addresses: List<String>, val name: String, val blocked: Boolean)

    private const val FILE = "spam"
    private const val KEY_LIST = "entries"

    private fun prefs(context: Context) = context.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    @Synchronized
    fun all(context: Context): List<Entry> {
        val array = JSONArray(prefs(context).getString(KEY_LIST, "[]"))
        return (0 until array.length()).map { i ->
            val o = array.getJSONObject(i)
            val list = o.getJSONArray("addresses")
            Entry(o.getString("key"), (0 until list.length()).map { list.getString(it) }, o.getString("name"), o.optBoolean("blocked"))
        }.sortedBy { it.name.lowercase() }
    }

    fun find(context: Context, addresses: List<String>): Entry? {
        val key = Recipients.groupKey(addresses)
        return all(context).firstOrNull { it.key == key }
    }

    /** True when this chat is in Spam and Spam is turned on. */
    fun isSpam(context: Context, addresses: List<String>): Boolean =
        Prefs.spamEnabled(context) && find(context, addresses) != null

    /** Keys of every chat in Spam, for filtering a whole list at once. */
    fun keys(context: Context): Set<String> =
        if (Prefs.spamEnabled(context)) all(context).map { it.key }.toSet() else emptySet()

    @Synchronized
    fun add(context: Context, addresses: List<String>, name: String, blocked: Boolean) {
        val entry = Entry(Recipients.groupKey(addresses), addresses, name, blocked)
        write(context, all(context).filter { it.key != entry.key } + entry)
    }

    @Synchronized
    fun remove(context: Context, key: String) = write(context, all(context).filter { it.key != key })

    private fun write(context: Context, list: List<Entry>) {
        val array = JSONArray()
        list.forEach { e ->
            val addresses = JSONArray()
            e.addresses.forEach { addresses.put(it) }
            array.put(JSONObject().put("key", e.key).put("addresses", addresses).put("name", e.name).put("blocked", e.blocked))
        }
        prefs(context).edit().putString(KEY_LIST, array.toString()).apply()
    }
}
