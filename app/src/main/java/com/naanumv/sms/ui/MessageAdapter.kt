package com.naanumv.sms.ui

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.text.SpannableString
import android.text.Spanned
import android.text.style.BackgroundColorSpan
import android.text.style.ForegroundColorSpan
import android.text.style.StyleSpan
import android.text.style.UnderlineSpan
import android.util.TypedValue
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import com.google.android.material.button.MaterialButton
import com.naanumv.sms.mms.StoredPart
import androidx.core.view.ViewCompat
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.color.MaterialColors
import com.naanumv.sms.R
import com.naanumv.sms.data.Contacts
import com.naanumv.sms.data.Message
import com.naanumv.sms.data.MessageState
import com.naanumv.sms.util.Format
import com.naanumv.sms.util.TextTools

class MessageAdapter(private val listener: Listener) : RecyclerView.Adapter<RecyclerView.ViewHolder>() {

    interface Listener {
        fun onMessageClick(message: Message)
        fun onToggleSelect(message: Message)

        /** Reply, Copy, Share and the rest, for the TalkBack actions menu. */
        fun actionsFor(message: Message): List<Pair<String, () -> Unit>>

        /** Opens a picture, video or file, or plays a voice message. */
        fun onOpenPart(message: Message, part: StoredPart)

        /** Shows a received picture in [view]. */
        fun loadPicture(part: StoredPart, view: ImageView)

        fun onCopyCode(code: String)
        fun onOpenLink(link: String)
    }

    private sealed class Row {
        data class Day(val key: Int, val label: String) : Row()
        data class Unread(val label: String) : Row()
        data class Msg(val message: Message) : Row()
    }

    private class DayHolder(view: View) : RecyclerView.ViewHolder(view) {
        val label: TextView = view.findViewById(R.id.day_label)
    }

    private class MessageHolder(view: View) : RecyclerView.ViewHolder(view) {
        val attachments: LinearLayout = view.findViewById(R.id.attachments)
        val body: TextView = view.findViewById(R.id.body)
        val meta: TextView = view.findViewById(R.id.meta)
        val quick: LinearLayout = view.findViewById(R.id.quick_actions)
        val actionIds = mutableListOf<Int>()
    }

    private var rows: List<Row> = emptyList()
    val selected = LinkedHashSet<Long>()
    var contactName: String = ""
    var groupChat: Boolean = false

    /** SIM names ("SIM 1 (Dhiraagu)") by subscription, shown on each message only when the phone has two SIMs. */
    var simLabels: Map<Int, String> = emptyMap()

    /** Message text size in sp. */
    var textSize: Float = 16f

    /** The first message that was unread when the chat opened; an "Unread messages" line goes above it. */
    var unreadFromId: Long = Long.MIN_VALUE

    /** Words being searched for in this chat, marked in each message; [currentMatchId] is the one in focus. */
    var highlight: String = ""
    var currentMatchId: Long = -1L

    val messages: List<Message>
        get() = rows.filterIsInstance<Row.Msg>().map { it.message }

    init {
        setHasStableIds(true)
    }

    fun submit(context: Context, list: List<Message>) {
        val built = ArrayList<Row>(list.size + 8)
        var lastDay = -1
        for (m in list) {
            val day = Format.dayKey(m.date)
            if (day != lastDay) {
                built.add(Row.Day(day, Format.dayHeading(context, m.date)))
                lastDay = day
            }
            if (m.id == unreadFromId) built.add(Row.Unread(context.getString(R.string.unread_divider)))
            built.add(Row.Msg(m))
        }
        rows = built
        selected.retainAll(list.map { it.id }.toSet())
        notifyDataSetChanged()
    }

    fun refreshSelection() = notifyItemRangeChanged(0, itemCount)

    fun positionOf(messageId: Long): Int =
        rows.indexOfFirst { it is Row.Msg && it.message.id == messageId }

    override fun getItemCount() = rows.size

    override fun getItemId(position: Int): Long = when (val r = rows[position]) {
        is Row.Day -> Long.MIN_VALUE + r.key
        is Row.Unread -> Long.MIN_VALUE + 1
        is Row.Msg -> r.message.id
    }

    override fun getItemViewType(position: Int): Int = when (val r = rows[position]) {
        is Row.Day, is Row.Unread -> TYPE_DAY
        is Row.Msg -> if (r.message.isIncoming) TYPE_IN else TYPE_OUT
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): RecyclerView.ViewHolder {
        val inflater = LayoutInflater.from(parent.context)
        return when (viewType) {
            TYPE_DAY -> DayHolder(inflater.inflate(R.layout.item_day_header, parent, false))
            TYPE_IN -> MessageHolder(inflater.inflate(R.layout.item_message_in, parent, false))
            else -> MessageHolder(inflater.inflate(R.layout.item_message_out, parent, false))
        }
    }

    override fun onBindViewHolder(holder: RecyclerView.ViewHolder, position: Int) {
        when (val r = rows[position]) {
            is Row.Day -> {
                val h = holder as DayHolder
                h.label.text = r.label
                ViewCompat.setAccessibilityHeading(h.label, true)
            }
            is Row.Unread -> {
                val h = holder as DayHolder
                h.label.text = r.label
                ViewCompat.setAccessibilityHeading(h.label, true)
            }
            is Row.Msg -> bindMessage(holder as MessageHolder, r.message)
        }
    }

    private fun bindMessage(h: MessageHolder, m: Message) {
        val ctx = h.itemView.context
        val time = Format.clock(ctx, m.date)
        val status = statusText(ctx, m.state)
        val sim = simLabels[m.subId]
        val isSelected = m.id in selected
        val selecting = selected.isNotEmpty()

        h.body.text = highlighted(h.body, m)
        h.body.setTextSize(TypedValue.COMPLEX_UNIT_SP, textSize)
        h.body.visibility = if (m.body.isEmpty() && m.parts.isNotEmpty()) View.GONE else View.VISIBLE
        bindAttachments(h, m)
        bindQuickActions(h, m, selecting)
        h.meta.text = listOfNotNull(status, time, sim).joinToString(" · ")
        StatusStyle.apply(h.meta, m.state)
        h.itemView.isActivated = isSelected

        // Who first, with the state for your own messages: "You delivered Hello 10:32". Read in one flow with spaces
        // only, as the chat list is and as Google Messages does (users, 2027-01-02): full stops made TalkBack pause
        // after the name and between the parts.
        val who = if (m.isIncoming) senderName(ctx, m) else status?.let { ctx.getString(R.string.you_status, it.lowercase()) } ?: ctx.getString(R.string.you)
        h.itemView.contentDescription = (listOfNotNull(ctx.getString(R.string.selected).takeIf { isSelected }, who) +
            m.parts.map { partLabel(ctx, it) } +
            listOfNotNull(m.body.takeIf { it.isNotEmpty() }, time,
                sim?.let { ctx.getString(if (m.isIncoming) R.string.received_on_sim else R.string.sent_from_sim, it) })
            ).joinToString(" ")

        h.itemView.setOnClickListener { if (selected.isNotEmpty()) listener.onToggleSelect(m) else listener.onMessageClick(m) }
        h.itemView.setOnLongClickListener { listener.onToggleSelect(m); true }
        A11y.setClickLabel(
            h.itemView,
            ctx.getString(
                when {
                    !selecting -> R.string.action_options
                    isSelected -> R.string.action_deselect
                    else -> R.string.action_select
                }
            )
        )
        A11y.setLongClickLabel(h.itemView, ctx.getString(if (isSelected) R.string.action_deselect else R.string.action_select))

        val actions = listener.actionsFor(m).toMutableList()
        if (!selecting) actions.add(ctx.getString(R.string.action_select) to { listener.onToggleSelect(m) })
        A11y.setActions(h.itemView, h.actionIds, actions)
    }

    /** In a group chat each message says who sent it; otherwise the chat's name. */
    private fun senderName(context: Context, m: Message): String =
        if (groupChat && m.address.isNotBlank()) Contacts.displayName(context, m.address) else contactName

    private fun bindAttachments(h: MessageHolder, m: Message) {
        h.attachments.removeAllViews()
        h.attachments.visibility = if (m.parts.isEmpty()) View.GONE else View.VISIBLE
        val ctx = h.itemView.context
        val density = ctx.resources.displayMetrics.density
        for (part in m.parts) {
            val view: View = if (part.isImage) {
                ImageView(ctx).apply {
                    layoutParams = LinearLayout.LayoutParams((220 * density).toInt(), LinearLayout.LayoutParams.WRAP_CONTENT)
                    adjustViewBounds = true
                    scaleType = ImageView.ScaleType.FIT_CENTER
                    minimumHeight = (120 * density).toInt()
                    listener.loadPicture(part, this)
                }
            } else {
                MaterialButton(ctx).apply {
                    text = if (part.isAudio) ctx.getString(R.string.play_voice) else ctx.getString(R.string.open_part, partLabel(ctx, part), part.name)
                    minHeight = (48 * density).toInt()
                }
            }
            view.setOnClickListener { listener.onOpenPart(m, part) }
            h.attachments.addView(view)
        }
    }

    /**
     * Copy code and Open link buttons under the bubble. They sit in the list like any button, so
     * TalkBack reaches them with a swipe and they never cover the screen. Copy code shows only while the
     * code is fresh (CodeButton); an older code is still copied from the message's options.
     */
    private fun bindQuickActions(h: MessageHolder, m: Message, selecting: Boolean) {
        h.quick.removeAllViews()
        val ctx = h.itemView.context
        val code = if (selecting || !com.naanumv.sms.util.CodeButton.shows(ctx, m.threadId, m.date)) null else TextTools.oneTimeCode(m.body)
        val links = if (selecting) emptyList() else TextTools.links(m.body)
        h.quick.visibility = if (code == null && links.isEmpty()) View.GONE else View.VISIBLE
        code?.let { c ->
            h.quick.addView(quickButton(h.quick, ctx.getString(R.string.copy_code_short), R.drawable.ic_copy) {
                com.naanumv.sms.util.CodeButton.copied(ctx, m.threadId, m.date)
                listener.onCopyCode(c)
            })
        }
        links.forEach { link ->
            h.quick.addView(
                quickButton(h.quick, ctx.getString(R.string.open_link_button, TextTools.linkHost(link)), R.drawable.ic_link) { listener.onOpenLink(link) }
            )
        }
    }

    private fun quickButton(parent: ViewGroup, label: String, icon: Int, onClick: () -> Unit): MaterialButton =
        (LayoutInflater.from(parent.context).inflate(R.layout.item_quick_button, parent, false) as MaterialButton).apply {
            text = label
            setIconResource(icon)
            setOnClickListener { onClick() }
        }

    private fun highlighted(view: TextView, m: Message): CharSequence {
        val starts = TextTools.matches(m.body, highlight)
        if (starts.isEmpty()) return m.body
        val text = SpannableString(m.body)
        val mark = MaterialColors.getColor(view, R.attr.mvMatch)
        for (start in starts) {
            val end = start + highlight.length
            text.setSpan(BackgroundColorSpan(mark), start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            text.setSpan(ForegroundColorSpan(Color.BLACK), start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            if (m.id == currentMatchId) {
                text.setSpan(StyleSpan(Typeface.BOLD), start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                text.setSpan(UnderlineSpan(), start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            }
        }
        return text
    }

    companion object {
        private const val TYPE_DAY = 0
        private const val TYPE_IN = 1
        private const val TYPE_OUT = 2

        /** "Picture", "Voice message", "Video" or "File". */
        fun partLabel(context: Context, part: StoredPart): String = context.getString(
            when {
                part.isImage -> R.string.attachment_picture
                part.isAudio -> R.string.attachment_audio
                part.isVideo -> R.string.attachment_video
                else -> R.string.attachment_file
            }
        )

        fun statusText(context: Context, state: MessageState): String? = when (state) {
            MessageState.RECEIVED -> null
            MessageState.SENDING -> context.getString(R.string.status_sending)
            MessageState.SENT -> context.getString(R.string.status_sent)
            MessageState.DELIVERED -> context.getString(R.string.status_delivered)
            MessageState.NOT_DELIVERED -> context.getString(R.string.status_not_delivered)
            MessageState.FAILED -> context.getString(R.string.status_failed)
        }
    }
}
