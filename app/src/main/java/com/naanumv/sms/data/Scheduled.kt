package com.naanumv.sms.data

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** A message waiting to go at [at] (milliseconds since 1970, so it keeps its moment across time zones). */
data class ScheduledMessage(
    val id: Long,
    val threadId: Long,
    val addresses: List<String>,
    val body: String,
    val subId: Int,
    val at: Long,
)

/** Scheduled messages, kept on the phone until they are sent or cancelled. */
object Scheduled {
    private const val KEY = "items"

    private fun prefs(context: Context) = context.getSharedPreferences("scheduled", Context.MODE_PRIVATE)

    @Synchronized
    fun all(context: Context): List<ScheduledMessage> {
        val raw = prefs(context).getString(KEY, null) ?: return emptyList()
        return try {
            val a = JSONArray(raw)
            (0 until a.length()).map { i ->
                val o = a.getJSONObject(i)
                val people = o.getJSONArray("addresses").let { p -> (0 until p.length()).map { p.getString(it) } }
                ScheduledMessage(o.getLong("id"), o.getLong("thread"), people, o.getString("body"), o.getInt("sub"), o.getLong("at"))
            }.sortedBy { it.at }
        } catch (e: Exception) {
            emptyList()
        }
    }

    fun forThread(context: Context, threadId: Long) = all(context).filter { it.threadId == threadId }

    @android.annotation.SuppressLint("ApplySharedPref")
    @Synchronized
    private fun save(context: Context, items: List<ScheduledMessage>) {
        val a = JSONArray()
        items.forEach {
            a.put(
                JSONObject().put("id", it.id).put("thread", it.threadId).put("addresses", JSONArray(it.addresses))
                    .put("body", it.body).put("sub", it.subId).put("at", it.at)
            )
        }
        // commit, not apply: the alarm may fire in a new process right after this.
        prefs(context).edit().putString(KEY, a.toString()).commit()
    }

    @Synchronized
    fun add(context: Context, threadId: Long, addresses: List<String>, body: String, subId: Int, at: Long): ScheduledMessage {
        val item = ScheduledMessage(System.currentTimeMillis(), threadId, addresses, body, subId, at)
        save(context, all(context) + item)
        return item
    }

    @Synchronized
    fun update(context: Context, item: ScheduledMessage) = save(context, all(context).map { if (it.id == item.id) item else it })

    @Synchronized
    fun remove(context: Context, ids: Collection<Long>) = save(context, all(context).filter { it.id !in ids })
}
