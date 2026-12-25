package com.naanumv.sms.data

import android.content.Context
import android.net.Uri
import com.naanumv.sms.send.SentMessage
import org.json.JSONArray
import org.json.JSONObject

data class Member(val number: String, val name: String)

data class Group(val id: Long, val name: String, val members: List<Member>)

/** One message sent to a whole group, with each person's saved SMS so delivery can be counted. */
data class Broadcast(val id: Long, val groupId: Long, val body: String, val date: Long, val sent: List<SentMessage>)

/** How far a group message got. */
data class GroupDelivery(
    val total: Int,
    val delivered: Int,
    val sent: Int,
    val sending: Int,
    val failed: Int,
    val unknown: Int,
    /** Each person with their state; null when it can't be known. */
    val people: List<Pair<String, MessageState?>>,
)

/** Saved groups (lists of people) and the messages sent to them, kept on this phone. */
object Groups {
    private const val FILE = "groups"
    private const val KEY_GROUPS = "groups"
    private const val KEY_BROADCASTS = "broadcasts"
    private const val MAX_BROADCASTS = 300

    private fun prefs(context: Context) = context.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    @Synchronized
    fun all(context: Context): List<Group> {
        val array = JSONArray(prefs(context).getString(KEY_GROUPS, "[]"))
        return (0 until array.length()).map { i ->
            val o = array.getJSONObject(i)
            val members = o.getJSONArray("members")
            Group(
                id = o.getLong("id"),
                name = o.getString("name"),
                members = (0 until members.length()).map { j ->
                    val m = members.getJSONObject(j)
                    Member(m.getString("number"), m.optString("name", m.getString("number")))
                },
            )
        }.sortedBy { it.name.lowercase() }
    }

    fun get(context: Context, id: Long): Group? = all(context).firstOrNull { it.id == id }

    /** Saves a new group (id 0) or replaces one; returns it with its id. */
    @Synchronized
    fun save(context: Context, group: Group): Group {
        val saved = if (group.id == 0L) group.copy(id = System.currentTimeMillis()) else group
        val list = all(context).filter { it.id != saved.id } + saved
        val array = JSONArray()
        list.forEach { g ->
            val members = JSONArray()
            g.members.forEach { members.put(JSONObject().put("number", it.number).put("name", it.name)) }
            array.put(JSONObject().put("id", g.id).put("name", g.name).put("members", members))
        }
        prefs(context).edit().putString(KEY_GROUPS, array.toString()).apply()
        return saved
    }

    @Synchronized
    fun delete(context: Context, id: Long) {
        val array = JSONArray()
        JSONArray(prefs(context).getString(KEY_GROUPS, "[]")).let { old ->
            for (i in 0 until old.length()) if (old.getJSONObject(i).getLong("id") != id) array.put(old.getJSONObject(i))
        }
        prefs(context).edit().putString(KEY_GROUPS, array.toString()).apply()
        writeBroadcasts(context, allBroadcasts(context).filter { it.groupId != id })
    }

    fun broadcasts(context: Context, groupId: Long): List<Broadcast> =
        allBroadcasts(context).filter { it.groupId == groupId }.sortedBy { it.date }

    @Synchronized
    fun addBroadcast(context: Context, broadcast: Broadcast) {
        writeBroadcasts(context, (allBroadcasts(context) + broadcast).takeLast(MAX_BROADCASTS))
    }

    @Synchronized
    fun removeBroadcast(context: Context, id: Long) {
        writeBroadcasts(context, allBroadcasts(context).filter { it.id != id })
    }

    /** Looks up each person's SMS in the store to count delivered, waiting and failed. */
    fun delivery(context: Context, broadcast: Broadcast, group: Group?): GroupDelivery {
        var delivered = 0
        var sent = 0
        var sending = 0
        var failed = 0
        var unknown = 0
        val people = broadcast.sent.map { s ->
            val state = s.uri?.let { SmsRepository.stateOf(context, it) }
            when (state) {
                MessageState.DELIVERED -> delivered++
                MessageState.SENT -> sent++
                MessageState.SENDING -> sending++
                MessageState.FAILED, MessageState.NOT_DELIVERED -> failed++
                else -> unknown++
            }
            val name = group?.members?.firstOrNull { it.number == s.address }?.name ?: s.address
            name to state
        }
        return GroupDelivery(broadcast.sent.size, delivered, sent, sending, failed, unknown, people)
    }

    @Synchronized
    private fun allBroadcasts(context: Context): List<Broadcast> {
        val array = JSONArray(prefs(context).getString(KEY_BROADCASTS, "[]"))
        return (0 until array.length()).map { i ->
            val o = array.getJSONObject(i)
            val sent = o.getJSONArray("sent")
            Broadcast(
                id = o.getLong("id"),
                groupId = o.getLong("group"),
                body = o.getString("body"),
                date = o.getLong("date"),
                sent = (0 until sent.length()).map { j ->
                    val s = sent.getJSONObject(j)
                    SentMessage(
                        s.getString("address"),
                        s.optString("uri").takeIf { it.isNotEmpty() }?.let(Uri::parse),
                        s.optInt("sub", Sims.NONE),
                    )
                },
            )
        }
    }

    private fun writeBroadcasts(context: Context, list: List<Broadcast>) {
        val array = JSONArray()
        list.forEach { b ->
            val sent = JSONArray()
            b.sent.forEach {
                sent.put(JSONObject().put("address", it.address).put("uri", it.uri?.toString() ?: "").put("sub", it.subId))
            }
            array.put(
                JSONObject().put("id", b.id).put("group", b.groupId).put("body", b.body)
                    .put("date", b.date).put("sent", sent)
            )
        }
        prefs(context).edit().putString(KEY_BROADCASTS, array.toString()).apply()
    }
}
