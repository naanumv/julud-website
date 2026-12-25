package com.naanumv.sms.ui

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.recyclerview.widget.RecyclerView
import com.naanumv.sms.databinding.ItemConversationBinding

/** Search results and contact suggestions, in the same look as the conversation list. */
class SimpleRowAdapter(
    private val clickLabel: String,
    private val onClick: (SimpleRow) -> Unit,
) : RecyclerView.Adapter<SimpleRowAdapter.Holder>() {

    class Holder(val ui: ItemConversationBinding) : RecyclerView.ViewHolder(ui.root)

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
        ui.name.text = row.title
        ui.snippet.text = row.text
        ui.time.text = row.time
        ui.root.contentDescription = row.description
        ui.root.setOnClickListener { onClick(row) }
        A11y.setClickLabel(ui.root, clickLabel)
    }
}
