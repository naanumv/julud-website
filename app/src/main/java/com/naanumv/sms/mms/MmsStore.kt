package com.naanumv.sms.mms

import android.content.ContentValues
import android.content.Context
import android.net.Uri

/** A saved MMS part: its text, or a picture, video, voice message or file to open. */
data class StoredPart(val id: Long, val contentType: String, val name: String, val text: String?) {
    val uri: Uri get() = Uri.parse("content://mms/part/$id")
    val isText: Boolean get() = contentType.startsWith("text/plain")
    val isSmil: Boolean get() = contentType == "application/smil"
    val isMedia: Boolean get() = !isText && !isSmil
    val isImage: Boolean get() = contentType.startsWith("image/")
    val isAudio: Boolean get() = contentType.startsWith("audio/")
    val isVideo: Boolean get() = contentType.startsWith("video/")
}

/** Reads and writes MMS in the phone's message store (content://mms). */
object MmsStore {
    val CONTENT_URI: Uri = Uri.parse("content://mms")
    const val BOX_INBOX = 1
    const val BOX_SENT = 2
    const val BOX_OUTBOX = 4
    const val BOX_FAILED = 5
    const val ADDR_FROM = 137
    const val ADDR_TO = 151
    const val ADDR_CC = 130
    private const val MESSAGE_SEND_REQ = 128
    private const val MESSAGE_RETRIEVE_CONF = 132

    /** The network fills this in for the sender of an outgoing MMS. */
    const val SELF_TOKEN = "insert-address-token"

    fun insert(
        context: Context,
        box: Int,
        threadId: Long,
        addresses: List<Pair<String, Int>>,
        parts: List<MmsPart>,
        dateMillis: Long,
        subId: Int,
        read: Boolean,
    ): Uri? {
        val resolver = context.contentResolver
        val values = ContentValues().apply {
            put("msg_box", box)
            put("thread_id", threadId)
            put("date", dateMillis / 1000)
            put("read", if (read) 1 else 0)
            put("seen", if (read) 1 else 0)
            put("m_type", if (box == BOX_INBOX) MESSAGE_RETRIEVE_CONF else MESSAGE_SEND_REQ)
            put("v", 18)
            put("ct_t", "application/vnd.wap.multipart.related")
            put("m_cls", "personal")
            put("text_only", if (parts.all { it.isText || it.isSmil }) 1 else 0)
        }
        val uri = try {
            if (subId >= 0) values.put("sub_id", subId)
            resolver.insert(CONTENT_URI, values)
        } catch (e: Exception) {
            values.remove("sub_id")
            try {
                resolver.insert(CONTENT_URI, values)
            } catch (e2: Exception) {
                null
            }
        } ?: return null
        val id = uri.lastPathSegment?.toLongOrNull() ?: return null
        try {
            for (part in parts) {
                val pv = ContentValues().apply {
                    put("mid", id)
                    put("ct", part.contentType)
                    put("name", part.name)
                    put("cl", part.name)
                    put("cid", "<${part.name}>")
                    put("seq", if (part.isSmil) -1 else 0)
                    if (part.isText || part.isSmil) {
                        put("chset", 106)
                        put("text", part.text)
                    }
                }
                val partUri = resolver.insert(Uri.parse("content://mms/$id/part"), pv) ?: continue
                if (!part.isText && !part.isSmil) resolver.openOutputStream(partUri)?.use { it.write(part.data) }
            }
            for ((address, type) in addresses) {
                val av = ContentValues().apply {
                    put("address", address)
                    put("type", type)
                    put("charset", 106)
                    put("msg_id", id)
                }
                resolver.insert(Uri.parse("content://mms/$id/addr"), av)
            }
        } catch (e: Exception) {
            // Keep what was saved; the message still shows.
        }
        return uri
    }

    fun setBox(context: Context, uri: Uri, box: Int) {
        try {
            context.contentResolver.update(uri, ContentValues().apply { put("msg_box", box) }, null, null)
        } catch (e: Exception) {
            // The message was deleted meanwhile.
        }
    }

    fun parts(context: Context, mmsId: Long): List<StoredPart> {
        val list = ArrayList<StoredPart>()
        try {
            context.contentResolver.query(
                Uri.parse("content://mms/part"), arrayOf("_id", "ct", "name", "cl", "text"),
                "mid=?", arrayOf(mmsId.toString()), null
            )?.use { c ->
                while (c.moveToNext()) {
                    val type = c.getString(1).orEmpty().lowercase()
                    val name = c.getString(2) ?: c.getString(3) ?: "part"
                    list.add(StoredPart(c.getLong(0), type, name, c.getString(4)))
                }
            }
        } catch (e: Exception) {
            // No parts to show.
        }
        return list
    }

    fun addresses(context: Context, mmsId: Long): List<Pair<String, Int>> {
        val list = ArrayList<Pair<String, Int>>()
        try {
            context.contentResolver.query(
                Uri.parse("content://mms/$mmsId/addr"), arrayOf("address", "type"), null, null, null
            )?.use { c ->
                while (c.moveToNext()) {
                    val a = c.getString(0) ?: continue
                    if (a != SELF_TOKEN) list.add(a to c.getInt(1))
                }
            }
        } catch (e: Exception) {
            // No addresses.
        }
        return list
    }
}
