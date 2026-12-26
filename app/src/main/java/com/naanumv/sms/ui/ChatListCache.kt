package com.naanumv.sms.ui

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import androidx.core.content.ContextCompat
import com.naanumv.sms.data.Conversation
import com.naanumv.sms.data.MessageState
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * A small copy of the chat list, kept in the app's private storage, so the list shows at once when
 * MV SMS opens. The fresh read from the phone's messages always replaces it a moment later, and new
 * messages update the list as they arrive, so nobody is left looking at old chats.
 */
object ChatListCache {
    private const val FILE = "chat_list_v1.json"

    fun load(context: Context): List<ConversationRow>? {
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.READ_SMS) != PackageManager.PERMISSION_GRANTED) return null
        val file = File(context.filesDir, FILE)
        if (!file.exists()) return null
        return try {
            val array = JSONArray(file.readText())
            (0 until array.length()).map { i ->
                val o = array.getJSONObject(i)
                val people = o.getJSONArray("addresses").let { a -> (0 until a.length()).map { a.getString(it) } }
                ConversationRow(
                    Conversation(
                        threadId = o.getLong("thread"),
                        address = o.getString("address"),
                        addresses = people,
                        snippet = o.getString("snippet"),
                        date = o.getLong("date"),
                        unread = o.getInt("unread"),
                        lastState = MessageState.valueOf(o.getString("state")),
                    ),
                    name = o.getString("name"),
                    photoUri = o.optString("photo").ifEmpty { null },
                    pinned = o.getBoolean("pinned"),
                    known = o.getBoolean("known"),
                    spam = o.getBoolean("spam"),
                )
            }
        } catch (e: Exception) {
            file.delete()
            null
        }
    }

    fun save(context: Context, rows: List<ConversationRow>) {
        val array = JSONArray()
        rows.forEach { r ->
            val c = r.conversation
            array.put(
                JSONObject()
                    .put("thread", c.threadId)
                    .put("address", c.address)
                    .put("addresses", JSONArray(c.addresses))
                    .put("snippet", c.snippet)
                    .put("date", c.date)
                    .put("unread", c.unread)
                    .put("state", c.lastState.name)
                    .put("name", r.name)
                    .put("photo", r.photoUri ?: "")
                    .put("pinned", r.pinned)
                    .put("known", r.known)
                    .put("spam", r.spam)
            )
        }
        try {
            val tmp = File(context.filesDir, "$FILE.tmp")
            tmp.writeText(array.toString())
            tmp.renameTo(File(context.filesDir, FILE))
        } catch (e: Exception) {
            // Only a speed-up: the list still loads from the phone's messages.
        }
    }
}
