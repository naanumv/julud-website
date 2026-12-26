package com.naanumv.sms.ui

import android.content.Context
import android.graphics.Typeface
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.BaseAdapter
import android.widget.TextView
import androidx.core.view.ViewCompat

/** The quick replies list, with headings ("For this chat", "For every chat") that TalkBack reads as headings. */
class QuickReplyList(private val context: Context, private val entries: List<Entry>) : BaseAdapter() {
    data class Entry(val text: String, val heading: Boolean = false)

    override fun getCount() = entries.size
    override fun getItem(position: Int) = entries[position]
    override fun getItemId(position: Int) = position.toLong()
    override fun getViewTypeCount() = 2
    override fun getItemViewType(position: Int) = if (entries[position].heading) 1 else 0
    override fun areAllItemsEnabled() = false
    override fun isEnabled(position: Int) = !entries[position].heading

    override fun getView(position: Int, convertView: View?, parent: ViewGroup): View {
        val entry = entries[position]
        val view = (convertView ?: LayoutInflater.from(context).inflate(android.R.layout.simple_list_item_1, parent, false)) as TextView
        view.text = entry.text
        if (entry.heading) {
            view.setTypeface(null, Typeface.BOLD)
            view.alpha = 0.8f
            view.minHeight = 0
        } else {
            view.setTypeface(null, Typeface.NORMAL)
            view.alpha = 1f
        }
        ViewCompat.setAccessibilityHeading(view, entry.heading)
        return view
    }
}
