package com.naanumv.sms.ui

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
 * The typing bar shared by a conversation and a new message: text box, SMS part counter,
 * SIM choice (when the phone has two SIMs) and Send. [onSend] returns false to keep the text.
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
        ui.sendButton.setOnClickListener { send() }
        ui.simButton.setOnClickListener { chooseSim() }
        refreshSims()
        updateCounter()
        updateSendButton()
    }

    /** Call when the screen comes back, as SIMs may have changed. */
    fun refreshSims() {
        sims = Sims.active(activity)
        if (sims.none { it.subId == subId }) subId = Sims.forThread(activity, threadId())
        ui.simButton.visibility = if (sims.size > 1) View.VISIBLE else View.GONE
        updateSimButton()
    }

    fun focus() {
        ui.messageInput.requestFocus()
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
        if (!onSend(body, subId)) return
        ui.messageInput.setText("")
        ui.sendButton.announceForAccessibility(activity.getString(R.string.status_sending))
        ui.sendButton.animate().scaleX(0.82f).scaleY(0.82f).setDuration(90).withEndAction {
            ui.sendButton.animate().scaleX(1f).scaleY(1f).setDuration(140).start()
        }.start()
    }
}
