package com.naanumv.sms.ui

import android.graphics.Typeface
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.recyclerview.widget.RecyclerView
import com.naanumv.sms.R
import com.naanumv.sms.databinding.ItemConversationBinding
import com.naanumv.sms.util.Format
import com.naanumv.sms.util.TextTools

class ConversationAdapter(private val listener: Listener) :
    RecyclerView.Adapter<ConversationAdapter.Holder>() {

    interface Listener {
        fun onOpen(row: ConversationRow)
        fun onToggle(row: ConversationRow)
        fun onDelete(row: ConversationRow)
        fun onMarkRead(row: ConversationRow)
        fun onMarkUnread(row: ConversationRow)
        fun onCall(row: ConversationRow)
        fun onPin(row: ConversationRow)
        fun onCopyCode(code: String)
        fun onSpam(row: ConversationRow)
    }

    class Holder(val ui: ItemConversationBinding) : RecyclerView.ViewHolder(ui.root) {
        val actionIds = mutableListOf<Int>()
    }

    var items: List<ConversationRow> = emptyList()
        private set
    val selected = LinkedHashSet<Long>()

    init {
        setHasStableIds(true)
    }

    fun submit(rows: List<ConversationRow>) {
        items = rows
        selected.retainAll(rows.map { it.conversation.threadId }.toSet())
        notifyDataSetChanged()
    }

    fun refreshSelection() = notifyItemRangeChanged(0, itemCount)

    override fun getItemCount() = items.size

    override fun getItemId(position: Int) = items[position].conversation.threadId

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
        Holder(ItemConversationBinding.inflate(LayoutInflater.from(parent.context), parent, false))

    override fun onBindViewHolder(holder: Holder, position: Int) {
        val row = items[position]
        val c = row.conversation
        val ui = holder.ui
        val ctx = ui.root.context
        val isSelected = c.threadId in selected
        val selecting = selected.isNotEmpty()

        Avatars.bind(ui.avatarInitial, ui.avatarPhoto, row.name, c.address, row.photoUri)
        ui.selectedCheck.visibility = if (isSelected) View.VISIBLE else View.GONE
        ui.pinIcon.visibility = if (row.pinned) View.VISIBLE else View.GONE
        ui.name.text = row.name
        val snippet = if (c.lastIsIncoming) c.snippet else ctx.getString(R.string.you_prefix, c.snippet)
        ui.snippet.text = snippet
        StatusStyle.apply(ui.statusIcon, c.lastState)
        // Said as "You, delivered: text", so the state comes before the words.
        val spokenSnippet = MessageAdapter.statusText(ctx, c.lastState)
            ?.let { ctx.getString(R.string.you_status_snippet, it.lowercase(), c.snippet) } ?: snippet
        val time = Format.shortTime(ctx, c.date)
        ui.time.text = time
        val bold = if (c.unread > 0) Typeface.BOLD else Typeface.NORMAL
        ui.name.setTypeface(null, bold)
        ui.snippet.setTypeface(null, bold)
        if (c.unread > 0) {
            ui.unreadBadge.visibility = View.VISIBLE
            ui.unreadBadge.text = if (c.unread > 99) "99+" else c.unread.toString()
        } else {
            ui.unreadBadge.visibility = View.GONE
        }
        ui.root.isActivated = isSelected
        // A one-time code in the newest message gets its own Copy code button, hidden while selecting.
        val code = if (c.lastIsIncoming && !selecting) TextTools.oneTimeCode(c.snippet) else null
        ui.codeButton.visibility = if (code != null) View.VISIBLE else View.GONE
        ui.codeButton.setOnClickListener { code?.let { listener.onCopyCode(it) } }

        ui.root.contentDescription = buildString {
            if (isSelected) append(ctx.getString(R.string.selected)).append(". ")
            if (row.pinned) append(ctx.getString(R.string.pinned)).append(". ")
            append(row.name).append(". ")
            if (c.unread > 0) {
                append(ctx.resources.getQuantityString(R.plurals.unread_count, c.unread, c.unread)).append(". ")
            }
            append(spokenSnippet).append(". ").append(time)
        }

        ui.root.setOnClickListener { if (selected.isNotEmpty()) listener.onToggle(row) else listener.onOpen(row) }
        ui.root.setOnLongClickListener { listener.onToggle(row); true }
        A11y.setClickLabel(
            ui.root,
            ctx.getString(
                when {
                    !selecting -> R.string.action_open
                    isSelected -> R.string.action_deselect
                    else -> R.string.action_select
                }
            )
        )
        A11y.setLongClickLabel(ui.root, ctx.getString(if (isSelected) R.string.action_deselect else R.string.action_select))

        val actions = mutableListOf<Pair<String, () -> Unit>>()
        if (!selecting) actions.add(ctx.getString(R.string.action_select) to { listener.onToggle(row) })
        if (code != null) actions.add(ctx.getString(R.string.copy_code_short) to { listener.onCopyCode(code) })
        if (c.unread > 0) actions.add(ctx.getString(R.string.mark_read) to { listener.onMarkRead(row) })
        else actions.add(ctx.getString(R.string.mark_unread) to { listener.onMarkUnread(row) })
        actions.add(ctx.getString(if (row.pinned) R.string.unpin else R.string.pin) to { listener.onPin(row) })
        if (!TextTools.isNamedSender(c.address)) actions.add(ctx.getString(R.string.call) to { listener.onCall(row) })
        actions.add(ctx.getString(if (row.spam) R.string.not_spam else R.string.move_to_spam) to { listener.onSpam(row) })
        actions.add(ctx.getString(R.string.delete_conversation) to { listener.onDelete(row) })
        A11y.setActions(ui.root, holder.actionIds, actions)
    }
}
