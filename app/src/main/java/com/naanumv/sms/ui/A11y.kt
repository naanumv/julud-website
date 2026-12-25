package com.naanumv.sms.ui

import android.view.View
import androidx.core.view.ViewCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat.AccessibilityActionCompat

/** TalkBack helpers: actions in the TalkBack actions menu, and the words said for a double tap. */
object A11y {
    /** Replaces the custom actions a recycled row had with [actions]. */
    fun setActions(view: View, ids: MutableList<Int>, actions: List<Pair<String, () -> Unit>>) {
        ids.forEach { ViewCompat.removeAccessibilityAction(view, it) }
        ids.clear()
        actions.forEach { (label, run) ->
            ids.add(ViewCompat.addAccessibilityAction(view, label) { _, _ -> run(); true })
        }
    }

    /** "Double tap to [label]" instead of "double tap to activate". */
    fun setClickLabel(view: View, label: String) {
        ViewCompat.replaceAccessibilityAction(view, AccessibilityActionCompat.ACTION_CLICK, label, null)
    }

    fun setLongClickLabel(view: View, label: String) {
        ViewCompat.replaceAccessibilityAction(view, AccessibilityActionCompat.ACTION_LONG_CLICK, label, null)
    }
}
