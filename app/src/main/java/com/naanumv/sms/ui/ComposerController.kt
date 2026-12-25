package com.naanumv.sms.ui

import android.Manifest
import android.animation.ValueAnimator
import android.content.pm.PackageManager
import android.net.Uri
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import com.google.android.material.chip.Chip
import com.naanumv.sms.mms.MmsMedia
import com.naanumv.sms.mms.MmsPart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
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
 * The typing bar shared by a conversation, a group and a new message: attachments, quick replies,
 * SIM choice (when the phone has two SIMs), text box with SMS part counter, and Send.
 * Text alone always goes as SMS (joined SMS when long); only attachments make an MMS.
 * [onSend] returns false to keep the text. Ctrl+Enter on a keyboard also sends.
 * Create it in onCreate, as it registers for the file picker's and microphone's results.
 */
class ComposerController(
    private val activity: AppCompatActivity,
    private val ui: LayoutComposerBinding,
    private val threadId: () -> Long?,
    private val onSend: (text: String, subId: Int, attachments: List<MmsPart>) -> Boolean,
) {
    private val attachments = ArrayList<MmsPart>()
    private val pickFile = activity.registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        uri?.let { addAttachment(it) }
    }
    private val micPermission = activity.registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) recordVoice() else say(activity.getString(R.string.voice_needs_mic))
    }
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
        ui.attachButton.setOnClickListener { chooseAttachment() }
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

    private fun say(text: String) = ui.messageInput.announceForAccessibility(text)

    private fun chooseAttachment() {
        val options = listOf(
            activity.getString(R.string.attach_picture) to { pickFile.launch(arrayOf("image/*", "video/*")) },
            activity.getString(R.string.attach_voice) to {
                if (ContextCompat.checkSelfPermission(activity, Manifest.permission.RECORD_AUDIO) ==
                    PackageManager.PERMISSION_GRANTED
                ) recordVoice() else micPermission.launch(Manifest.permission.RECORD_AUDIO)
            },
            activity.getString(R.string.attach_file) to { pickFile.launch(arrayOf("*/*")) },
        )
        MaterialAlertDialogBuilder(activity)
            .setTitle(R.string.attach)
            .setItems(options.map { it.first }.toTypedArray()) { _, which -> options[which].second() }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun recordVoice() = VoiceRecorder(activity) { addPart(it) }.show()

    private fun addAttachment(uri: Uri) {
        val ctx = activity.applicationContext
        val room = MmsMedia.maxMessageSize(ctx, subId) - attachments.sumOf { it.data.size } - 2048
        activity.lifecycleScope.launch {
            val prepared = withContext(Dispatchers.IO) { MmsMedia.prepare(ctx, uri, room) }
            val part = prepared.part
            if (part == null) {
                val text = activity.getString(prepared.problem ?: R.string.attach_unreadable)
                Toast.makeText(activity, text, Toast.LENGTH_LONG).show()
                say(text)
            } else {
                addPart(part)
            }
        }
    }

    private fun addPart(part: MmsPart) {
        attachments.add(part)
        val label = activity.getString(R.string.attachment_chip, kindOf(part), part.name, kb(part.data.size))
        val chip = Chip(activity).apply {
            text = label
            isCloseIconVisible = true
            closeIconContentDescription = activity.getString(R.string.remove_recipient, part.name)
            setOnCloseIconClickListener {
                attachments.remove(part)
                ui.attachments.removeView(this)
                if (attachments.isEmpty()) ui.attachments.visibility = View.GONE
                updateCounter()
                updateSendButton()
                say(activity.getString(R.string.attachment_removed, part.name))
            }
        }
        ui.attachments.addView(chip)
        ui.attachments.visibility = View.VISIBLE
        updateCounter()
        updateSendButton()
        say(activity.getString(R.string.attachment_added, label))
    }

    private fun kindOf(part: MmsPart): String = activity.getString(
        when {
            part.contentType.startsWith("image/") -> R.string.attachment_picture
            part.contentType.startsWith("audio/") -> R.string.attachment_audio
            part.contentType.startsWith("video/") -> R.string.attachment_video
            else -> R.string.attachment_file
        }
    )

    private fun kb(bytes: Int): Int = (bytes + 1023) / 1024

    private fun updateCounter() {
        if (attachments.isNotEmpty()) {
            // With attachments the message goes as one MMS, so SMS parts don't apply.
            val text = activity.resources.getQuantityString(
                R.plurals.mms_counter, attachments.size, attachments.size, kb(attachments.sumOf { it.data.size })
            )
            ui.segmentCounter.visibility = View.VISIBLE
            ui.segmentCounter.text = text
            ui.segmentCounter.contentDescription = text
            lastParts = 0
            return
        }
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
        val hasText = text.isNotBlank() || attachments.isNotEmpty()
        ui.sendButton.isEnabled = hasText
        ui.sendButton.alpha = if (hasText) 1f else 0.45f
    }

    private fun send() {
        val body = text.trim()
        if (body.isEmpty() && attachments.isEmpty()) return
        val parts = SegmentCounter.count(body).parts
        if (attachments.isEmpty() && parts > LONG_PARTS) {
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
        if (!onSend(body, subId, attachments.toList())) return
        ui.messageInput.setText("")
        attachments.clear()
        ui.attachments.removeAllViews()
        ui.attachments.visibility = View.GONE
        updateCounter()
        updateSendButton()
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
