package com.naanumv.sms.data

import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.net.Uri
import android.provider.Telephony
import android.provider.Telephony.Sms

/** Reads and writes the phone's SMS store. Writing works only while this is the default SMS app. */
object SmsRepository {
    private const val SUB_ID = "sub_id"

    fun conversations(context: Context): List<Conversation> {
        val projection = arrayOf(Sms.THREAD_ID, Sms.ADDRESS, Sms.BODY, Sms.DATE, Sms.TYPE, Sms.READ)
        val latest = LinkedHashMap<Long, Conversation>()
        val unread = HashMap<Long, Int>()
        query(context, Sms.CONTENT_URI, projection, null, null, "${Sms.DATE} DESC")?.use { c ->
            val iThread = c.getColumnIndexOrThrow(Sms.THREAD_ID)
            val iAddress = c.getColumnIndexOrThrow(Sms.ADDRESS)
            val iBody = c.getColumnIndexOrThrow(Sms.BODY)
            val iDate = c.getColumnIndexOrThrow(Sms.DATE)
            val iType = c.getColumnIndexOrThrow(Sms.TYPE)
            val iRead = c.getColumnIndexOrThrow(Sms.READ)
            while (c.moveToNext()) {
                val thread = c.getLong(iThread)
                val type = c.getInt(iType)
                if (type == Sms.MESSAGE_TYPE_DRAFT) continue
                if (type == Sms.MESSAGE_TYPE_INBOX && c.getInt(iRead) == 0) {
                    unread[thread] = (unread[thread] ?: 0) + 1
                }
                if (!latest.containsKey(thread)) {
                    latest[thread] = Conversation(
                        threadId = thread,
                        address = c.getString(iAddress).orEmpty(),
                        snippet = c.getString(iBody).orEmpty(),
                        date = c.getLong(iDate),
                        unread = 0,
                        lastIsIncoming = type == Sms.MESSAGE_TYPE_INBOX,
                    )
                }
            }
        }
        return latest.values.map { it.copy(unread = unread[it.threadId] ?: 0) }
    }

    fun messages(context: Context, threadId: Long): List<Message> =
        readMessages(context, "${Sms.THREAD_ID}=?", arrayOf(threadId.toString()), "${Sms.DATE} ASC")

    /** Messages whose text or number contains [text], newest first, at most [limit]. */
    fun search(context: Context, text: String, limit: Int = 200): List<Message> {
        val like = "%${text.replace("%", "").replace("_", "")}%"
        return readMessages(
            context, "${Sms.BODY} LIKE ? OR ${Sms.ADDRESS} LIKE ?", arrayOf(like, like),
            "${Sms.DATE} DESC", limit
        )
    }

    fun latestMessage(context: Context, threadId: Long): Message? =
        readMessages(context, "${Sms.THREAD_ID}=?", arrayOf(threadId.toString()), "${Sms.DATE} DESC", 1)
            .firstOrNull()

    private fun readMessages(
        context: Context,
        selection: String,
        args: Array<String>,
        order: String,
        limit: Int = Int.MAX_VALUE,
    ): List<Message> {
        val list = ArrayList<Message>()
        query(context, Sms.CONTENT_URI, null, selection, args, order)?.use { c ->
            val iId = c.getColumnIndexOrThrow(Sms._ID)
            val iThread = c.getColumnIndexOrThrow(Sms.THREAD_ID)
            val iAddress = c.getColumnIndexOrThrow(Sms.ADDRESS)
            val iBody = c.getColumnIndexOrThrow(Sms.BODY)
            val iDate = c.getColumnIndexOrThrow(Sms.DATE)
            val iType = c.getColumnIndexOrThrow(Sms.TYPE)
            val iStatus = c.getColumnIndex(Sms.STATUS)
            val iRead = c.getColumnIndexOrThrow(Sms.READ)
            val iSub = c.getColumnIndex(SUB_ID)
            while (c.moveToNext() && list.size < limit) {
                val type = c.getInt(iType)
                if (type == Sms.MESSAGE_TYPE_DRAFT) continue
                list.add(
                    Message(
                        id = c.getLong(iId),
                        threadId = c.getLong(iThread),
                        address = c.getString(iAddress).orEmpty(),
                        body = c.getString(iBody).orEmpty(),
                        date = c.getLong(iDate),
                        type = type,
                        status = if (iStatus >= 0) c.getInt(iStatus) else Sms.STATUS_NONE,
                        read = c.getInt(iRead) != 0,
                        subId = if (iSub >= 0) c.getInt(iSub) else -1,
                    )
                )
            }
        }
        return list
    }

    /** The conversation id for a number, or -1 if the phone can't give one. */
    fun threadIdFor(context: Context, address: String): Long = try {
        Telephony.Threads.getOrCreateThreadId(context, address)
    } catch (e: Exception) {
        -1L
    }

    fun insertOutgoing(context: Context, address: String, body: String, subId: Int): Uri? {
        val values = ContentValues().apply {
            put(Sms.ADDRESS, address)
            put(Sms.BODY, body)
            put(Sms.DATE, System.currentTimeMillis())
            put(Sms.READ, 1)
            put(Sms.SEEN, 1)
            put(Sms.TYPE, Sms.MESSAGE_TYPE_OUTBOX)
            put(Sms.STATUS, Sms.STATUS_NONE)
        }
        return insert(context, values, subId)
    }

    fun insertIncoming(context: Context, address: String, body: String, sentAt: Long, subId: Int): Uri? {
        val values = ContentValues().apply {
            put(Sms.ADDRESS, address)
            put(Sms.BODY, body)
            put(Sms.DATE, System.currentTimeMillis())
            put(Sms.DATE_SENT, sentAt)
            put(Sms.READ, 0)
            put(Sms.SEEN, 0)
            put(Sms.TYPE, Sms.MESSAGE_TYPE_INBOX)
        }
        return insert(context, values, subId)
    }

    /** Saves with the SIM it used; some phones lack that column, so it retries without it. */
    private fun insert(context: Context, values: ContentValues, subId: Int): Uri? {
        if (subId >= 0) {
            values.put(SUB_ID, subId)
            try {
                return context.contentResolver.insert(Sms.CONTENT_URI, values)
            } catch (e: Exception) {
                values.remove(SUB_ID)
            }
        }
        return try {
            context.contentResolver.insert(Sms.CONTENT_URI, values)
        } catch (e: Exception) {
            null
        }
    }

    fun typeOf(context: Context, uri: Uri): Int =
        query(context, uri, arrayOf(Sms.TYPE), null, null, null)?.use { c ->
            if (c.moveToFirst()) c.getInt(0) else -1
        } ?: -1

    fun statusOf(context: Context, uri: Uri): Int =
        query(context, uri, arrayOf(Sms.STATUS), null, null, null)?.use { c ->
            if (c.moveToFirst()) c.getInt(0) else Sms.STATUS_NONE
        } ?: Sms.STATUS_NONE

    /** Where a saved message stands now, or null if it was deleted. */
    fun stateOf(context: Context, uri: Uri): MessageState? =
        query(context, uri, arrayOf(Sms.TYPE, Sms.STATUS), null, null, null)?.use { c ->
            if (c.moveToFirst()) messageState(c.getInt(0), c.getInt(1)) else null
        }

    fun setType(context: Context, uri: Uri, type: Int) =
        update(context, uri, ContentValues().apply { put(Sms.TYPE, type) })

    fun setStatus(context: Context, uri: Uri, status: Int) =
        update(context, uri, ContentValues().apply { put(Sms.STATUS, status) })

    fun markThreadRead(context: Context, threadId: Long) {
        val values = ContentValues().apply { put(Sms.READ, 1); put(Sms.SEEN, 1) }
        update(context, Sms.CONTENT_URI, values, "${Sms.THREAD_ID}=? AND ${Sms.READ}=0", arrayOf(threadId.toString()))
    }

    fun markAllRead(context: Context) {
        val values = ContentValues().apply { put(Sms.READ, 1); put(Sms.SEEN, 1) }
        update(context, Sms.CONTENT_URI, values, "${Sms.READ}=0", null)
    }

    /** Returns how many messages were deleted. */
    fun deleteMessages(context: Context, ids: Collection<Long>): Int {
        var deleted = 0
        for (id in ids) {
            deleted += delete(context, ContentUris.withAppendedId(Sms.CONTENT_URI, id), null, null)
        }
        return deleted
    }

    /** Returns how many messages were deleted. */
    fun deleteThreads(context: Context, threadIds: Collection<Long>): Int {
        var deleted = 0
        for (thread in threadIds) {
            deleted += delete(context, Sms.CONTENT_URI, "${Sms.THREAD_ID}=?", arrayOf(thread.toString()))
        }
        return deleted
    }

    private fun delete(context: Context, uri: Uri, selection: String?, args: Array<String>?): Int = try {
        context.contentResolver.delete(uri, selection, args)
    } catch (e: Exception) {
        0
    }

    private fun update(
        context: Context,
        uri: Uri,
        values: ContentValues,
        selection: String? = null,
        args: Array<String>? = null,
    ): Int = try {
        context.contentResolver.update(uri, values, selection, args)
    } catch (e: Exception) {
        0
    }

    private fun query(
        context: Context,
        uri: Uri,
        projection: Array<String>?,
        selection: String?,
        args: Array<String>?,
        order: String?,
    ): Cursor? = try {
        context.contentResolver.query(uri, projection, selection, args, order)
    } catch (e: Exception) {
        null
    }
}
