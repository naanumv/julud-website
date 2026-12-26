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
    /** True when the person moved this chat to Spam (and Spam is on). */
    val spam: Boolean = false,
    /** Unsent text left in this chat's text box. */
    val draft: String? = null,
    /** The next message scheduled in this chat, and how many are scheduled. */
    val scheduled: com.naanumv.sms.data.ScheduledMessage? = null,
    val scheduledCount: Int = 0,
    /** Hidden from the main list until a new message comes, or it is unarchived. */
    val archived: Boolean = false,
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
