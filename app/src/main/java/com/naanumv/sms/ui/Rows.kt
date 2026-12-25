package com.naanumv.sms.ui

import com.naanumv.sms.data.Conversation

/** A conversation with its contact name and picture already looked up. */
data class ConversationRow(val conversation: Conversation, val name: String, val photoUri: String?, val pinned: Boolean)

/** One search result or contact suggestion, shown with the conversation row layout. */
data class SimpleRow(
    val key: String,
    val title: String,
    val text: String,
    val time: String,
    val photoUri: String?,
    val description: String,
)
