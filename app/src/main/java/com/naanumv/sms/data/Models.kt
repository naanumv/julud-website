package com.naanumv.sms.data

import android.provider.Telephony.Sms
import com.naanumv.sms.mms.StoredPart

data class Conversation(
    val threadId: Long,
    /** The first person; [addresses] holds everyone in a group conversation. */
    val address: String,
    val addresses: List<String>,
    val snippet: String,
    val date: Long,
    val unread: Int,
    /** Where the newest message stands: received, or sending, sent, delivered or failed. */
    val lastState: MessageState,
) {
    val lastIsIncoming: Boolean get() = lastState == MessageState.RECEIVED
}

data class Message(
    val id: Long,
    val threadId: Long,
    val address: String,
    val body: String,
    val date: Long,
    val type: Int,
    val status: Int,
    val read: Boolean,
    val subId: Int,
    /** Pictures, voice messages and files of an MMS. */
    val parts: List<StoredPart> = emptyList(),
) {
    val isIncoming: Boolean get() = type == Sms.MESSAGE_TYPE_INBOX

    /** MMS ids are stored as negative numbers, so they never clash with SMS ids. */
    val isMms: Boolean get() = id < 0

    val state: MessageState get() = messageState(type, status)
}

enum class MessageState { RECEIVED, SENDING, SENT, DELIVERED, NOT_DELIVERED, FAILED }

/** Where a message stands, from its type and delivery status in the SMS store. */
fun messageState(type: Int, status: Int): MessageState = when {
    type == Sms.MESSAGE_TYPE_INBOX -> MessageState.RECEIVED
    type == Sms.MESSAGE_TYPE_FAILED -> MessageState.FAILED
    type == Sms.MESSAGE_TYPE_OUTBOX || type == Sms.MESSAGE_TYPE_QUEUED -> MessageState.SENDING
    status == Sms.STATUS_COMPLETE -> MessageState.DELIVERED
    status == Sms.STATUS_FAILED -> MessageState.NOT_DELIVERED
    else -> MessageState.SENT
}
