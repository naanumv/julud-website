package com.naanumv.sms.ui

import android.text.method.LinkMovementMethod
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.view.ViewCompat
import com.google.android.material.button.MaterialButton
import com.google.android.material.divider.MaterialDivider
import com.naanumv.sms.R

/**
 * Builds the rows of a settings-style page in code, all in one look: section headings
 * (marked as headings for TalkBack), two-line rows, buttons and plain notes.
 */
class Page(private val content: LinearLayout) {
    private val context = content.context
    private val density = context.resources.displayMetrics.density
    private fun dp(value: Int) = (value * density).toInt()

    fun clear() = content.removeAllViews()

    fun heading(text: String, divider: Boolean = content.childCount > 0): TextView {
        if (divider) content.addView(MaterialDivider(context).apply {
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
                .apply { topMargin = dp(8) }
        })
        val view = TextView(context).apply {
            this.text = text
            setTextAppearance(com.google.android.material.R.style.TextAppearance_Material3_TitleSmall)
            setTextColor(com.google.android.material.color.MaterialColors.getColor(this, androidx.appcompat.R.attr.colorPrimary))
            setPadding(dp(20), dp(20), dp(20), dp(6))
            textAlignment = View.TEXT_ALIGNMENT_VIEW_START
        }
        ViewCompat.setAccessibilityHeading(view, true)
        content.addView(view)
        return view
    }

    /** A two-line row; [actions] go in the TalkBack actions menu too. */
    fun row(
        title: String,
        summary: String? = null,
        clickLabel: String? = null,
        actions: List<Pair<String, () -> Unit>> = emptyList(),
        onClick: (() -> Unit)? = null,
    ): View {
        val view = LayoutInflater.from(context).inflate(R.layout.item_setting_row, content, false)
        view.findViewById<TextView>(R.id.row_title).text = title
        view.findViewById<TextView>(R.id.row_summary).apply {
            text = summary
            visibility = if (summary.isNullOrEmpty()) View.GONE else View.VISIBLE
        }
        if (onClick != null) {
            view.setOnClickListener { onClick() }
            clickLabel?.let { A11y.setClickLabel(view, it) }
        } else {
            view.isClickable = false
            view.background = null
        }
        if (actions.isNotEmpty()) A11y.setActions(view, mutableListOf(), actions)
        content.addView(view)
        return view
    }

    fun button(text: String, icon: Int? = null, tonal: Boolean = false, onClick: () -> Unit): MaterialButton {
        val button = LayoutInflater.from(context).inflate(
            if (tonal) R.layout.item_quick_button else R.layout.item_page_button, content, false
        ) as MaterialButton
        button.text = text
        icon?.let { button.setIconResource(it) }
        (button.layoutParams as? ViewGroup.MarginLayoutParams)?.apply {
            marginStart = dp(20)
            marginEnd = dp(20)
            topMargin = dp(8)
        }
        button.setOnClickListener { onClick() }
        content.addView(button)
        return button
    }

    fun note(text: CharSequence, links: Boolean = false): TextView {
        val view = TextView(context).apply {
            this.text = text
            setTextAppearance(com.google.android.material.R.style.TextAppearance_Material3_BodyLarge)
            setTextColor(com.google.android.material.color.MaterialColors.getColor(this, com.google.android.material.R.attr.colorOnSurfaceVariant))
            setPadding(dp(20), dp(6), dp(20), dp(6))
            textAlignment = View.TEXT_ALIGNMENT_VIEW_START
            textDirection = View.TEXT_DIRECTION_FIRST_STRONG
            setLineSpacing(dp(3).toFloat(), 1f)
            if (links) movementMethod = LinkMovementMethod.getInstance()
        }
        content.addView(view)
        return view
    }

    fun addView(view: View) = content.addView(view)
}
