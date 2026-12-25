package com.naanumv.sms.ui

import android.animation.ValueAnimator
import android.util.TypedValue
import android.view.KeyEvent
import android.view.View
import androidx.appcompat.app.AppCompatActivity
import androidx.core.widget.doAfterTextChanged
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.naanumv.sms.R
import com.naanumv.sms.data.Sim
import com.naanumv.sms.data.Sims
import com.naanumv.sms.databinding.LayoutComposerBinding
import com.naanumv.sms.util.Prefs
import com.naanumv.sms.util.SegmentCounter

/**
 * The typing bar shared by a conversation, a group and a new message: quick replies, SIM choice
 * (when the phone has two SIMs), text box with SMS part counter, and Send. [onSend] returns
 * false to keep the text. Ctrl+Enter on a keyboard also sends.
 */
class ComposerController(
    private val activity: AppCompatActivity,
    private val ui: LayoutComposerBinding,
    private val threadId: () -> Long?,
    private val onSend: (text: String, subId: Int) -> Boolean,
) {
    private var sims: List<Sim> = emptyList()
    var subId: Int = Sims.NONE
        private set
    private var lastParts = 0

    var text: String
        get() = ui.messageInput.text?.toString().orEmpty()
        set(value) {
            ui.messageInput.setText(value)
            ui.messageInput.setSelection(value.length)
        }

    init {
        ui.messageInput.doAfterTextChanged {
            updateCounter()
            updateSendButton()
        }
        ui.messageInput.setOnKeyListener { _, keyCode, event ->
            if (keyCode == KeyEvent.KEYCODE_ENTER && event.isCtrlPressed && event.action == KeyEvent.ACTION_DOWN) {
                send()
                true
            } else false
        }
        ui.sendButton.setOnClickListener { send() }
        ui.simButton.setOnClickListener { chooseSim() }
        ui.quickButton.setOnClickListener { chooseQuickReply() }
        refresh()
        updateCounter()
        updateSendButton()
    }

    /** Call when the screen comes back: SIMs and the text size may have changed. */
    fun refresh() {
        sims = Sims.active(activity)
        if (sims.none { it.subId == subId }) subId = Sims.forThread(activity, threadId())
        ui.simButton.visibility = if (sims.size > 1) View.VISIBLE else View.GONE
        updateSimButton()
        ui.messageInput.setTextSize(TypedValue.COMPLEX_UNIT_SP, Prefs.textSize(activity))
    }

    fun focus() {
        ui.messageInput.requestFocus()
    }

    /** Puts a short quote of [message] at the start, for Reply; the person can delete it. */
    fun quote(message: String) {
        val short = message.replace('\n', ' ').trim().let { if (it.length > 40) it.take(40) + "..." else it }
        text = activity.getString(R.string.quote_format, short) + "\n" + text
        focus()
        ui.messageInput.announceForAccessibility(activity.getString(R.string.quote_added, short))
    }

    private fun updateSimButton() {
        val sim = sims.firstOrNull { it.subId == subId } ?: return
        ui.simButton.text = sim.shortLabel(activity)
        ui.simButton.contentDescription = activity.getString(R.string.sim_button_description, sim.label(activity))
    }

    private fun chooseSim() {
        if (sims.size < 2) return
        val labels = sims.map { it.label(activity) }.toTypedArray()
        val checked = sims.indexOfFirst { it.subId == subId }
        MaterialAlertDialogBuilder(activity)
            .setTitle(R.string.choose_sim)
            .setSingleChoiceItems(labels, checked) { dialog, which ->
                subId = sims[which].subId
                threadId()?.let { Prefs.setThreadSim(activity, it, subId) }
                updateSimButton()
                ui.simButton.announceForAccessibility(activity.getString(R.string.sim_chosen, labels[which]))
                dialog.dismiss()
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun chooseQuickReply() {
        val replies = Prefs.quickReplies(activity, activity.getString(R.string.default_quick_replies))
        MaterialAlertDialogBuilder(activity)
            .setTitle(R.string.quick_replies)
            .setItems(replies.toTypedArray()) { _, which ->
                val current = text
                text = if (current.isBlank()) replies[which] else current.trimEnd() + " " + replies[which]
                focus()
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun updateCounter() {
        val info = SegmentCounter.count(ui.messageInput.text ?: "")
        if (info.parts == 0) {
            ui.segmentCounter.visibility = View.GONE
            lastParts = 0
            return
        }
        ui.segmentCounter.visibility = View.VISIBLE
        val res = activity.resources
        ui.segmentCounter.text = res.getQuantityString(R.plurals.counter, info.parts, info.parts, info.remaining)
        ui.segmentCounter.contentDescription = res.getQuantityString(
            if (info.unicode) R.plurals.counter_spoken_unicode else R.plurals.counter_spoken,
            info.parts, info.parts, info.remaining
        )
        // Say it when the text grows into another SMS part, so it's clear it still goes as SMS.
        if (info.parts != lastParts && info.parts > 1) {
            ui.messageInput.announceForAccessibility(res.getQuantityString(R.plurals.parts_announce, info.parts, info.parts))
        }
        lastParts = info.parts
    }

    private fun updateSendButton() {
        val hasText = text.isNotBlank()
        ui.sendButton.isEnabled = hasText
        ui.sendButton.alpha = if (hasText) 1f else 0.45f
    }

    private fun send() {
        val body = text.trim()
        if (body.isEmpty()) return
        val parts = SegmentCounter.count(body).parts
        if (parts > LONG_PARTS) {
            MaterialAlertDialogBuilder(activity)
                .setTitle(R.string.long_message_title)
                .setMessage(activity.getString(R.string.long_message_text, parts))
                .setPositiveButton(R.string.send) { _, _ -> deliver(body) }
                .setNegativeButton(R.string.cancel, null)
                .show()
        } else {
            deliver(body)
        }
    }

    private fun deliver(body: String) {
        if (!onSend(body, subId)) return
        ui.messageInput.setText("")
        ui.sendButton.announceForAccessibility(activity.getString(R.string.status_sending))
        if (ValueAnimator.areAnimatorsEnabled()) {
            ui.sendButton.animate().scaleX(0.82f).scaleY(0.82f).setDuration(90).withEndAction {
                ui.sendButton.animate().scaleX(1f).scaleY(1f).setDuration(140).start()
            }.start()
        }
    }

    companion object {
        /** Above this many SMS parts, the app checks before sending. */
        private const val LONG_PARTS = 10
    }
}
