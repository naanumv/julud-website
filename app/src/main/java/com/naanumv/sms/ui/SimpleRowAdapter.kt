package com.naanumv.sms.ui

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.naanumv.sms.databinding.ItemConversationBinding

/**
 * Search results, contact suggestions and groups, in the same look as the conversation list.
 * [actions] are offered in the TalkBack actions menu and, on a long press, as a list.
 */
class SimpleRowAdapter(
    private val clickLabel: String,
    private val onClick: (SimpleRow) -> Unit,
    private val actions: (SimpleRow) -> List<Pair<String, () -> Unit>> = { emptyList() },
) : RecyclerView.Adapter<SimpleRowAdapter.Holder>() {

    class Holder(val ui: ItemConversationBinding) : RecyclerView.ViewHolder(ui.root) {
        val actionIds = mutableListOf<Int>()
    }

    private var rows: List<SimpleRow> = emptyList()

    fun submit(list: List<SimpleRow>) {
        rows = list
        notifyDataSetChanged()
    }

    override fun getItemCount() = rows.size

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
        Holder(ItemConversationBinding.inflate(LayoutInflater.from(parent.context), parent, false))

    override fun onBindViewHolder(holder: Holder, position: Int) {
        val row = rows[position]
        val ui = holder.ui
        Avatars.bind(ui.avatarInitial, ui.avatarPhoto, row.title, row.key, row.photoUri)
        ui.selectedCheck.visibility = View.GONE
        ui.unreadBadge.visibility = View.GONE
        ui.pinIcon.visibility = View.GONE
        ui.statusIcon.visibility = View.GONE
        ui.name.text = row.title
        ui.snippet.text = row.text
        ui.time.text = row.time
        ui.root.contentDescription = row.description
        ui.root.setOnClickListener { onClick(row) }
        A11y.setClickLabel(ui.root, clickLabel)
        val list = actions(row)
        A11y.setActions(ui.root, holder.actionIds, list)
        if (list.isEmpty()) {
            ui.root.setOnLongClickListener(null)
            ui.root.isLongClickable = false
        } else {
            ui.root.setOnLongClickListener {
                MaterialAlertDialogBuilder(it.context)
                    .setTitle(row.title)
                    .setItems(list.map { a -> a.first }.toTypedArray()) { _, which -> list[which].second() }
                    .show()
                true
            }
        }
    }
}
