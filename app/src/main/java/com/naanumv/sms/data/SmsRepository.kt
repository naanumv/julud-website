package com.naanumv.sms.data

import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.net.Uri
import android.provider.Telephony
import android.provider.Telephony.Sms
import com.naanumv.sms.R
import com.naanumv.sms.mms.MmsStore

/**
 * Reads and writes the phone's SMS and MMS store. Writing works only while this is the
 * default SMS app. MMS ids are given as negative numbers (see [Message.isMms]).
 */
object SmsRepository {
    private const val SUB_ID = "sub_id"
    private val CANONICAL = Uri.parse("content://mms-sms/canonical-addresses")
    private val THREADS = Uri.parse("content://mms-sms/conversations?simple=true")

    private class Latest(val date: Long, val address: String, val snippet: String, val state: MessageState)

    fun conversations(context: Context): List<Conversation> {
        // Every message's text is not read here (users, 2027-01-02: the list took seconds to open, and a message that
        // had just come in showed late). Only the small columns go through all messages, to find each chat's newest
        // message and count the unread; the text and sender are then read for those newest messages alone.
        val newest = HashMap<Long, Long>() // thread -> id of its newest SMS
        val latest = HashMap<Long, Latest>()
        val unread = HashMap<Long, Int>()
        val projection = arrayOf(Sms._ID, Sms.THREAD_ID, Sms.DATE, Sms.TYPE, Sms.READ, Sms.STATUS)
        val states = HashMap<Long, Pair<Long, MessageState>>() // SMS id -> (date, state)
        query(context, Sms.CONTENT_URI, projection, null, null, "${Sms.DATE} DESC")?.use { c ->
            while (c.moveToNext()) {
                val thread = c.getLong(1)
                val type = c.getInt(3)
                if (type == Sms.MESSAGE_TYPE_DRAFT) continue
                if (type == Sms.MESSAGE_TYPE_INBOX && c.getInt(4) == 0) unread[thread] = (unread[thread] ?: 0) + 1
                if (!newest.containsKey(thread)) {
                    val id = c.getLong(0)
                    newest[thread] = id
                    states[id] = c.getLong(2) to messageState(type, c.getInt(5))
                }
            }
        }
        val texts = HashMap<Long, Pair<String, String>>() // SMS id -> (address, body)
        newest.values.chunked(500).forEach { ids ->
            query(context, Sms.CONTENT_URI, arrayOf(Sms._ID, Sms.ADDRESS, Sms.BODY), "${Sms._ID} IN (${ids.joinToString(",")})", null, null)?.use { c ->
                while (c.moveToNext()) texts[c.getLong(0)] = c.getString(1).orEmpty() to c.getString(2).orEmpty()
            }
        }
        for ((thread, id) in newest) {
            val (date, state) = states.getValue(id)
            val (address, body) = texts[id] ?: ("" to "")
            latest[thread] = Latest(date, address, body, state)
        }
        // MMS: newest per conversation, kept when newer than the newest SMS there.
        val mmsLatest = HashMap<Long, Pair<Long, Long>>() // thread -> (mms id, date)
        val mmsBox = HashMap<Long, Int>()
        query(context, MmsStore.CONTENT_URI, arrayOf("_id", "thread_id", "date", "msg_box", "read"), null, null, "date DESC")?.use { c ->
            while (c.moveToNext()) {
                val thread = c.getLong(1)
                val box = c.getInt(3)
                if (box == MmsStore.BOX_INBOX && c.getInt(4) == 0) unread[thread] = (unread[thread] ?: 0) + 1
                if (!mmsLatest.containsKey(thread)) {
                    mmsLatest[thread] = c.getLong(0) to c.getLong(2) * 1000
                    mmsBox[thread] = box
                }
            }
        }
        val recipients = threadRecipients(context)
        for ((thread, mms) in mmsLatest) {
            val (id, date) = mms
            if ((latest[thread]?.date ?: 0L) >= date) continue
            val parts = MmsStore.parts(context, id)
            val state = mmsState(mmsBox[thread] ?: MmsStore.BOX_SENT)
            val from = if (state == MessageState.RECEIVED) {
                MmsStore.addresses(context, id).firstOrNull { it.second == MmsStore.ADDR_FROM }?.first
            } else null
            latest[thread] = Latest(date, from ?: recipients[thread]?.firstOrNull().orEmpty(), mmsSnippet(context, parts), state)
        }
        return latest.entries.sortedByDescending { it.value.date }.map { (thread, l) ->
            val people = recipients[thread]?.takeIf { it.isNotEmpty() } ?: listOf(l.address)
            Conversation(
                threadId = thread,
                address = l.address.ifEmpty { people.first() },
                addresses = people,
                snippet = l.snippet,
                date = l.date,
                unread = unread[thread] ?: 0,
                lastState = l.state,
            )
        }
    }

    /**
     * When the newest message on the phone came, received or sent (0: none). Only the date column, newest first,
     * reading the first row, so it is quick even with many messages.
     */
    fun newestMessageDate(context: Context): Long {
        val sms = query(context, Sms.CONTENT_URI, arrayOf(Sms.DATE), "${Sms.TYPE} != ${Sms.MESSAGE_TYPE_DRAFT}", null, "${Sms.DATE} DESC")?.use { c ->
            if (c.moveToFirst()) c.getLong(0) else 0L
        } ?: 0L
        val mms = query(context, MmsStore.CONTENT_URI, arrayOf("date"), null, null, "date DESC")?.use { c ->
            if (c.moveToFirst()) c.getLong(0) * 1000 else 0L
        } ?: 0L
        return maxOf(sms, mms)
    }

    /** Everyone in each conversation, from the phone's own list of conversations. */
    fun threadRecipients(context: Context): Map<Long, List<String>> {
        val canonical = HashMap<Long, String>()
        query(context, CANONICAL, arrayOf("_id", "address"), null, null, null)?.use { c ->
            while (c.moveToNext()) canonical[c.getLong(0)] = c.getString(1).orEmpty()
        }
        val map = HashMap<Long, List<String>>()
        query(context, THREADS, arrayOf("_id", "recipient_ids"), null, null, null)?.use { c ->
            while (c.moveToNext()) {
                val ids = c.getString(1).orEmpty().split(' ').mapNotNull { it.toLongOrNull() }
                map[c.getLong(0)] = ids.mapNotNull { canonical[it] }.filter { it.isNotBlank() }
            }
        }
        return map
    }

    fun recipientsOf(context: Context, threadId: Long): List<String> = threadRecipients(context)[threadId].orEmpty()

    private fun mmsSnippet(context: Context, parts: List<com.naanumv.sms.mms.StoredPart>): String {
        val text = parts.filter { it.isText }.joinToString(" ") { it.text.orEmpty() }.trim()
        val media = parts.firstOrNull { it.isMedia }
        val label = when {
            media == null -> null
            media.isImage -> context.getString(R.string.attachment_picture)
            media.isAudio -> context.getString(R.string.attachment_audio)
            media.isVideo -> context.getString(R.string.attachment_video)
            else -> context.getString(R.string.attachment_file)
        }
        return listOfNotNull(label, text.ifEmpty { null }).joinToString(": ")
    }

    fun messages(context: Context, threadId: Long): List<Message> {
        val sms = readSms(context, "${Sms.THREAD_ID}=?", arrayOf(threadId.toString()), "${Sms.DATE} ASC")
        val mms = readMms(context, "thread_id=?", arrayOf(threadId.toString()))
        return (sms + mms).sortedBy { it.date }
    }

    /** Messages whose text or number contains [text], newest first, at most [limit]. */
    fun search(context: Context, text: String, limit: Int = 200): List<Message> {
        val like = "%${text.replace("%", "").replace("_", "")}%"
        val sms = readSms(
            context, "${Sms.BODY} LIKE ? OR ${Sms.ADDRESS} LIKE ?", arrayOf(like, like), "${Sms.DATE} DESC", limit
        )
        val mmsIds = HashSet<Long>()
        query(context, Uri.parse("content://mms/part"), arrayOf("mid"), "ct='text/plain' AND text LIKE ?", arrayOf(like), null)?.use { c ->
            while (c.moveToNext() && mmsIds.size < limit) mmsIds.add(c.getLong(0))
        }
        val mms = if (mmsIds.isEmpty()) emptyList()
        else readMms(context, "_id IN (${mmsIds.joinToString(",")})", null)
        return (sms + mms).sortedByDescending { it.date }.take(limit)
    }

    private fun readSms(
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

    private fun readMms(context: Context, selection: String, args: Array<String>?): List<Message> {
        val list = ArrayList<Message>()
        query(context, MmsStore.CONTENT_URI, null, selection, args, "date ASC")?.use { c ->
            val iId = c.getColumnIndexOrThrow("_id")
            val iThread = c.getColumnIndexOrThrow("thread_id")
            val iDate = c.getColumnIndexOrThrow("date")
            val iBox = c.getColumnIndexOrThrow("msg_box")
            val iRead = c.getColumnIndexOrThrow("read")
            val iType = c.getColumnIndex("m_type")
            val iSub = c.getColumnIndex(SUB_ID)
            while (c.moveToNext()) {
                // Skip download notices (m_type 130); only whole messages are shown.
                if (iType >= 0 && c.getInt(iType) == 130) continue
                val id = c.getLong(iId)
                val box = c.getInt(iBox)
                val parts = MmsStore.parts(context, id)
                val incoming = box == MmsStore.BOX_INBOX
                val addresses = MmsStore.addresses(context, id)
                val address = if (incoming) addresses.firstOrNull { it.second == MmsStore.ADDR_FROM }?.first
                else addresses.firstOrNull { it.second == MmsStore.ADDR_TO }?.first
                list.add(
                    Message(
                        id = -id,
                        threadId = c.getLong(iThread),
                        address = address.orEmpty(),
                        body = parts.filter { it.isText }.joinToString("\n") { it.text.orEmpty() }.trim(),
                        date = c.getLong(iDate) * 1000,
                        type = when (box) {
                            MmsStore.BOX_INBOX -> Sms.MESSAGE_TYPE_INBOX
                            MmsStore.BOX_OUTBOX -> Sms.MESSAGE_TYPE_OUTBOX
                            MmsStore.BOX_FAILED -> Sms.MESSAGE_TYPE_FAILED
                            else -> Sms.MESSAGE_TYPE_SENT
                        },
                        status = Sms.STATUS_NONE,
                        read = c.getInt(iRead) != 0,
                        subId = if (iSub >= 0) c.getInt(iSub) else -1,
                        parts = parts.filter { it.isMedia },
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

    /** The conversation id for a group of numbers, or -1. */
    fun threadIdFor(context: Context, addresses: Set<String>): Long = try {
        Telephony.Threads.getOrCreateThreadId(context, addresses)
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

    private fun mmsState(box: Int): MessageState = when (box) {
        MmsStore.BOX_OUTBOX -> MessageState.SENDING
        MmsStore.BOX_FAILED -> MessageState.FAILED
        MmsStore.BOX_INBOX -> MessageState.RECEIVED
        else -> MessageState.SENT
    }

    /** Where a saved SMS or MMS stands now, or null if it was deleted. */
    fun stateOf(context: Context, uri: Uri): MessageState? {
        if (uri.authority == "mms") {
            return query(context, uri, arrayOf("msg_box"), null, null, null)?.use { c ->
                if (c.moveToFirst()) mmsState(c.getInt(0)) else null
            }
        }
        return query(context, uri, arrayOf(Sms.TYPE, Sms.STATUS), null, null, null)?.use { c ->
            if (c.moveToFirst()) messageState(c.getInt(0), c.getInt(1)) else null
        }
    }

    fun setType(context: Context, uri: Uri, type: Int) =
        update(context, uri, ContentValues().apply { put(Sms.TYPE, type) })

    fun setStatus(context: Context, uri: Uri, status: Int) =
        update(context, uri, ContentValues().apply { put(Sms.STATUS, status) })

    fun markThreadRead(context: Context, threadId: Long) = markThreadsRead(context, listOf(threadId))

    /** Marks many conversations read in a few database calls (hundreds of chats stay quick). */
    fun markThreadsRead(context: Context, threadIds: Collection<Long>) {
        val values = ContentValues().apply { put(Sms.READ, 1); put(Sms.SEEN, 1) }
        threadIds.chunked(200).forEach { chunk ->
            val marks = chunk.joinToString(",") { "?" }
            val args = chunk.map { it.toString() }.toTypedArray()
            update(context, Sms.CONTENT_URI, values, "${Sms.THREAD_ID} IN ($marks) AND ${Sms.READ}=0", args)
            update(context, MmsStore.CONTENT_URI, values, "thread_id IN ($marks) AND read=0", args)
        }
    }

    /** Marks a conversation unread again: its newest received message becomes unread. */
    fun markThreadUnread(context: Context, threadId: Long) {
        messages(context, threadId).lastOrNull { it.isIncoming }?.let { setRead(context, listOf(it.id), false) }
    }

    /** Marks [message] and every message received after it in the chat as unread. */
    fun markUnreadFrom(context: Context, threadId: Long, message: Message) {
        val ids = messages(context, threadId).filter { it.isIncoming && it.date >= message.date }.map { it.id }
        setRead(context, ids, false)
    }

    /** SMS have positive ids, MMS negative ones. */
    private fun setRead(context: Context, ids: Collection<Long>, read: Boolean) {
        val values = ContentValues().apply { put(Sms.READ, if (read) 1 else 0) }
        ids.forEach { id ->
            if (id >= 0) update(context, Sms.CONTENT_URI, values, "${Sms._ID}=?", arrayOf(id.toString()))
            else update(context, MmsStore.CONTENT_URI, values, "_id=?", arrayOf((-id).toString()))
        }
    }

    fun markAllRead(context: Context) {
        val values = ContentValues().apply { put(Sms.READ, 1); put(Sms.SEEN, 1) }
        update(context, Sms.CONTENT_URI, values, "${Sms.READ}=0", null)
        update(context, MmsStore.CONTENT_URI, values, "read=0", null)
    }

    /** Deletes SMS (positive ids) and MMS (negative ids); returns how many were deleted. */
    fun deleteMessages(context: Context, ids: Collection<Long>): Int {
        var deleted = 0
        for (id in ids) {
            val uri = if (id < 0) ContentUris.withAppendedId(MmsStore.CONTENT_URI, -id)
            else ContentUris.withAppendedId(Sms.CONTENT_URI, id)
            deleted += delete(context, uri, null, null)
        }
        return deleted
    }

    /** Returns how many messages were deleted. */
    fun deleteThreads(context: Context, threadIds: Collection<Long>): Int {
        var deleted = 0
        for (thread in threadIds) {
            val args = arrayOf(thread.toString())
            deleted += delete(context, Sms.CONTENT_URI, "${Sms.THREAD_ID}=?", args)
            deleted += delete(context, MmsStore.CONTENT_URI, "thread_id=?", args)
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
