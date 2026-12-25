package com.naanumv.sms.data

import android.provider.Telephony.Sms

data class Conversation(
    val threadId: Long,
    val address: String,
    val snippet: String,
    val date: Long,
    val unread: Int,
    val lastIsIncoming: Boolean,
)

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
) {
    val isIncoming: Boolean get() = type == Sms.MESSAGE_TYPE_INBOX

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
