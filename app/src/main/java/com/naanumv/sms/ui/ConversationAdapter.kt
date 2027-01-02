package com.naanumv.sms.ui

import android.graphics.Typeface
import com.google.android.material.color.MaterialColors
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
        fun onSendScheduledNow(row: ConversationRow)
        fun onCancelScheduled(row: ConversationRow)
        fun onArchive(row: ConversationRow)
    }

    class Holder(val ui: ItemConversationBinding) : RecyclerView.ViewHolder(ui.root) {
        val actionIds = mutableListOf<Int>()

        /** When the shown scheduled message goes; the countdown ticks only while the row is on screen. */
        var scheduledAt = 0L

        /** While TalkBack is on the countdown, its words hold still, so the seconds aren't read out. */
        private var heard = false

        init {
            ui.scheduleCountdown.accessibilityDelegate = object : android.view.View.AccessibilityDelegate() {
                override fun onInitializeAccessibilityNodeInfo(host: android.view.View, info: android.view.accessibility.AccessibilityNodeInfo) {
                    super.onInitializeAccessibilityNodeInfo(host, info)
                    info.text = countdownText()
                }

                override fun sendAccessibilityEventUnchecked(host: android.view.View, event: android.view.accessibility.AccessibilityEvent) {
                    val type = event.eventType
                    if (type == android.view.accessibility.AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUSED) heard = true
                    if (type == android.view.accessibility.AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUS_CLEARED) heard = false
                    super.sendAccessibilityEventUnchecked(host, event)
                }
            }
        }

        private fun countdownText(): String {
            val ctx = ui.root.context
            return ctx.getString(com.naanumv.sms.R.string.scheduled_in, Format.countdown(ctx, scheduledAt - System.currentTimeMillis()))
        }

        val tick: Runnable = object : Runnable {
            override fun run() {
                if (scheduledAt == 0L) return
                if (!heard || ui.scheduleCountdown.text.isNullOrEmpty()) ui.scheduleCountdown.text = countdownText()
                if (ui.root.isAttachedToWindow) ui.root.postDelayed(this, 1000L - System.currentTimeMillis() % 1000L)
            }
        }
    }

    override fun onViewAttachedToWindow(holder: Holder) {
        holder.ui.root.removeCallbacks(holder.tick)
        holder.tick.run()
    }

    override fun onViewDetachedFromWindow(holder: Holder) {
        holder.ui.root.removeCallbacks(holder.tick)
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
        val plainSnippet = if (c.lastIsIncoming) c.snippet else ctx.getString(R.string.you_prefix, c.snippet)
        // Said as "You, delivered: text", so the state comes before the words.
        var spokenSnippet = MessageAdapter.statusText(ctx, c.lastState)
            ?.let { ctx.getString(R.string.you_status_snippet, it.lowercase(), c.snippet) } ?: plainSnippet
        val scheduled = row.scheduled
        val accent = MaterialColors.getColor(ui.snippet, androidx.appcompat.R.attr.colorPrimary)
        when {
            // Unsent text in the box comes first: "Draft: see you at 5".
            row.draft != null -> {
                val label = ctx.getString(R.string.draft_label)
                ui.snippet.text = labelled(label, row.draft.replace('\n', ' '), accent)
                ui.statusIcon.visibility = View.GONE
                spokenSnippet = "$label: ${row.draft}"
            }
            scheduled != null -> {
                val label = ctx.getString(R.string.scheduled_for, Format.scheduleTime(ctx, scheduled.at))
                ui.snippet.text = labelled(label, scheduled.body.replace('\n', ' '), accent)
                ui.statusIcon.setImageResource(R.drawable.ic_schedule)
                ui.statusIcon.imageTintList = android.content.res.ColorStateList.valueOf(accent)
                ui.statusIcon.visibility = View.VISIBLE
                spokenSnippet = "$label: ${scheduled.body}"
            }
            else -> {
                ui.snippet.text = plainSnippet
                StatusStyle.apply(ui.statusIcon, c.lastState)
            }
        }
        // Time left on the next scheduled message, with Send now and Cancel beside it.
        holder.ui.root.removeCallbacks(holder.tick)
        holder.scheduledAt = if (scheduled != null && !selecting) scheduled.at else 0L
        ui.scheduleBar.visibility = if (holder.scheduledAt != 0L) View.VISIBLE else View.GONE
        if (holder.scheduledAt != 0L) {
            holder.tick.run()
            ui.scheduleSendNow.setOnClickListener { listener.onSendScheduledNow(row) }
            ui.scheduleCancel.setOnClickListener { listener.onCancelScheduled(row) }
            ui.scheduleSendNow.contentDescription = ctx.getString(R.string.scheduled_send_now_for, row.name)
            ui.scheduleCancel.contentDescription = ctx.getString(R.string.scheduled_cancel_for, row.name)
        }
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
        // A fresh one-time code in the newest message gets its own Copy code button, hidden while selecting and
        // once the code is old (CodeButton).
        val code = if (c.lastIsIncoming && !selecting && com.naanumv.sms.util.CodeButton.shows(ctx, c.threadId, c.date))
            TextTools.oneTimeCode(c.snippet) else null
        val copy = { it: String -> com.naanumv.sms.util.CodeButton.copied(ctx, c.threadId, c.date); listener.onCopyCode(it) }
        ui.codeButton.visibility = if (code != null) View.VISIBLE else View.GONE
        ui.codeButton.setOnClickListener { code?.let(copy) }

        // Read in one flow with spaces only, as Google Messages does (users, 2026-12-27): full stops and commas made
        // TalkBack pause after the name and around the status. The order stays as it was.
        ui.root.contentDescription = listOfNotNull(
            ctx.getString(R.string.selected).takeIf { isSelected },
            ctx.getString(R.string.pinned).takeIf { row.pinned },
            row.name,
            ctx.resources.getQuantityString(R.plurals.unread_count, c.unread, c.unread).takeIf { c.unread > 0 },
            spokenSnippet,
            time,
            ctx.resources.getQuantityString(R.plurals.scheduled_count, row.scheduledCount, row.scheduledCount).takeIf { row.scheduledCount > 1 }
        ).joinToString(" ")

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
        if (code != null) actions.add(ctx.getString(R.string.copy_code_short) to { copy(code) })
        if (c.unread > 0) actions.add(ctx.getString(R.string.mark_read) to { listener.onMarkRead(row) })
        else actions.add(ctx.getString(R.string.mark_unread) to { listener.onMarkUnread(row) })
        actions.add(ctx.getString(if (row.pinned) R.string.unpin else R.string.pin) to { listener.onPin(row) })
        actions.add(ctx.getString(if (row.archived) R.string.unarchive else R.string.archive) to { listener.onArchive(row) })
        if (!TextTools.isNamedSender(c.address)) actions.add(ctx.getString(R.string.call) to { listener.onCall(row) })
        actions.add(ctx.getString(if (row.spam) R.string.not_spam else R.string.move_to_spam) to { listener.onSpam(row) })
        actions.add(ctx.getString(R.string.delete_conversation) to { listener.onDelete(row) })
        A11y.setActions(ui.root, holder.actionIds, actions)
    }

    /** "Draft: text" with the label in the accent colour and bold, so it stands apart from a sent message. */
    private fun labelled(label: String, text: String, color: Int): CharSequence =
        android.text.SpannableStringBuilder().apply {
            append(label, android.text.style.ForegroundColorSpan(color), android.text.Spannable.SPAN_EXCLUSIVE_EXCLUSIVE)
            setSpan(android.text.style.StyleSpan(Typeface.BOLD), 0, label.length, android.text.Spannable.SPAN_EXCLUSIVE_EXCLUSIVE)
            append(": ").append(text)
        }
}
