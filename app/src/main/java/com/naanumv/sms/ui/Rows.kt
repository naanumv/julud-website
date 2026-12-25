package com.naanumv.sms.ui

import com.naanumv.sms.data.Conversation
import com.naanumv.sms.util.TextTools

/** A conversation with its contact name and picture already looked up. */
data class ConversationRow(
    val conversation: Conversation,
    val name: String,
    val photoUri: String?,
    val pinned: Boolean,
    /** True when the number is saved in the phone's contacts. */
    val known: Boolean,
) {
    val isGroup: Boolean get() = conversation.addresses.size > 1
    val isBusiness: Boolean get() = !isGroup && TextTools.isBusinessSender(conversation.address)
    val isUnknown: Boolean get() = !isGroup && !isBusiness && !known
}

/** One search result or contact suggestion, shown with the conversation row layout. */
data class SimpleRow(
    val key: String,
    val title: String,
    val text: String,
    val time: String,
    val photoUri: String?,
    val description: String,
)
