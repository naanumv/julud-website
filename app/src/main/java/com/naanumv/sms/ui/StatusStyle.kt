package com.naanumv.sms.ui

import android.content.res.ColorStateList
import android.view.View
import android.widget.ImageView
import android.widget.TextView
import androidx.appcompat.content.res.AppCompatResources
import androidx.core.content.ContextCompat
import androidx.core.widget.TextViewCompat
import com.google.android.material.color.MaterialColors
import com.naanumv.sms.R
import com.naanumv.sms.data.MessageState

/** Icon and colour for a message's state, so it can be seen at a glance as well as heard. */
object StatusStyle {
    fun icon(state: MessageState): Int? = when (state) {
        MessageState.RECEIVED -> null
        MessageState.SENDING -> R.drawable.ic_schedule
        MessageState.SENT -> R.drawable.ic_check
        MessageState.DELIVERED -> R.drawable.ic_done_all
        MessageState.NOT_DELIVERED, MessageState.FAILED -> R.drawable.ic_error
    }

    fun color(view: View, state: MessageState): Int = when (state) {
        MessageState.FAILED, MessageState.NOT_DELIVERED -> ContextCompat.getColor(view.context, R.color.status_error)
        MessageState.DELIVERED -> ContextCompat.getColor(view.context, R.color.status_ok)
        else -> MaterialColors.getColor(view, com.google.android.material.R.attr.colorOnSurfaceVariant)
    }

    /** Puts the state's icon in front of [text], sized to the text and in the state's colour. */
    fun apply(text: TextView, state: MessageState) {
        val color = color(text, state)
        text.setTextColor(color)
        val drawable = icon(state)?.let { AppCompatResources.getDrawable(text.context, it)?.mutate() }
        val size = (text.textSize * 1.25f).toInt()
        drawable?.setBounds(0, 0, size, size)
        TextViewCompat.setCompoundDrawablesRelative(text, drawable, null, null, null)
        TextViewCompat.setCompoundDrawableTintList(text, ColorStateList.valueOf(color))
        text.compoundDrawablePadding = (4 * text.resources.displayMetrics.density).toInt()
    }

    fun apply(image: ImageView, state: MessageState) {
        val icon = icon(state)
        if (icon == null) {
            image.visibility = View.GONE
            return
        }
        image.setImageResource(icon)
        image.imageTintList = ColorStateList.valueOf(color(image, state))
        image.visibility = View.VISIBLE
    }
}
