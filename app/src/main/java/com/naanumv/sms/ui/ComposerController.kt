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
import com.naanumv.sms.data.ChatQuickReplies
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
    /** Who the message goes to, so each person's saved SIM can be picked. */
    private val people: () -> List<String>,
    /** False in a group chat, where one MMS goes to everyone from one SIM. */
    private val separate: Boolean = true,
    /** Set in a chat: long-press Send (or the TalkBack action) schedules the text instead. */
    private val onSchedule: ((text: String, subId: Int) -> Unit)? = null,
    /** Set in a chat: opens where this chat's own quick replies are edited. */
    private val onEditChatReplies: (() -> Unit)? = null,
    private val onSend: (text: String, subId: Int, attachments: List<MmsPart>) -> Boolean,
) {
    private fun autoSim(): Int =
        if (separate) Sims.forPeople(activity, people(), sims) else Sims.forMms(activity, people(), Sims.EACH_PERSON)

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

    /** True once the SIM was picked by hand here; [oneOff] when only for the next message. */
    private var manual = false
    private var oneOff = false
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
        if (onSchedule != null) {
            ui.sendButton.setOnLongClickListener { schedule(); true }
            A11y.setLongClickLabel(ui.sendButton, activity.getString(R.string.schedule_send))
        }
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
        if (!manual || (subId != Sims.EACH_PERSON && sims.none { it.subId == subId })) {
            manual = false
            subId = autoSim()
        }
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

    /** Call when people are added or removed: picks their saved SIM unless one was chosen by hand. */
    fun peopleChanged() {
        if (manual) return
        subId = autoSim()
        updateSimButton()
    }

    private fun updateSimButton() {
        if (subId == Sims.EACH_PERSON) {
            ui.simButton.text = activity.getString(R.string.sim_each_short)
            ui.simButton.contentDescription = activity.getString(R.string.sim_each_description)
            return
        }
        val sim = sims.firstOrNull { it.subId == subId } ?: return
        ui.simButton.text = sim.shortLabel(activity)
        val person = people().singleOrNull()
        val saved = person != null && Sims.savedFor(activity, person, sims)?.subId == subId
        ui.simButton.contentDescription = activity.getString(
            if (saved) R.string.sim_button_saved_description else R.string.sim_button_description, sim.label(activity)
        )
    }

    /**
     * For one person: use a SIM always for them, or just for this message. For several people:
     * each person's own saved SIM, or one SIM for everyone in this send.
     */
    private fun chooseSim() {
        if (sims.size < 2) return
        val to = people()
        val person = to.singleOrNull()
        val choices = (if (to.size > 1 && separate) listOf(Sims.EACH_PERSON) else emptyList()) + sims.map { it.subId }
        val labels = choices.map { id ->
            if (id == Sims.EACH_PERSON) activity.getString(R.string.sim_each_option)
            else sims.first { it.subId == id }.label(activity)
        }.toTypedArray()
        var picked = choices.indexOf(subId).coerceAtLeast(0)
        val use = { which: Int, remember: Boolean ->
            subId = choices[which]
            manual = true
            oneOff = person != null && !remember
            if (person != null && remember) Prefs.setPersonSim(activity, person, subId)
            updateSimButton()
            val name = person?.let { com.naanumv.sms.data.Contacts.displayName(activity, it) }
            say(
                if (person != null && remember) activity.getString(R.string.sim_saved_for, labels[which], name)
                else activity.getString(R.string.sim_chosen, labels[which])
            )
        }
        val dialog = MaterialAlertDialogBuilder(activity)
            .setTitle(R.string.choose_sim)
            .setSingleChoiceItems(labels, picked) { _, which -> picked = which }
            .setNegativeButton(R.string.cancel, null)
        if (person != null) {
            val name = com.naanumv.sms.data.Contacts.displayName(activity, person)
            dialog.setPositiveButton(activity.getString(R.string.sim_always_for, name)) { _, _ -> use(picked, true) }
            dialog.setNeutralButton(R.string.sim_just_this) { _, _ -> use(picked, false) }
        } else {
            dialog.setPositiveButton(R.string.sim_use) { _, _ -> use(picked, false) }
        }
        dialog.show()
    }

    /** This chat's own quick replies first, under their heading, then the general list. */
    private fun chooseQuickReply() {
        val general = Prefs.quickReplies(activity, activity.getString(R.string.default_quick_replies))
        val own = if (onEditChatReplies != null) ChatQuickReplies.get(activity, people()) else emptyList()
        val entries = ArrayList<QuickReplyList.Entry>()
        if (own.isNotEmpty()) {
            entries.add(QuickReplyList.Entry(activity.getString(R.string.quick_replies_this_chat), heading = true))
            own.forEach { entries.add(QuickReplyList.Entry(it)) }
            entries.add(QuickReplyList.Entry(activity.getString(R.string.quick_replies_general), heading = true))
        }
        general.forEach { entries.add(QuickReplyList.Entry(it)) }
        val builder = MaterialAlertDialogBuilder(activity)
            .setTitle(R.string.quick_replies)
            .setAdapter(QuickReplyList(activity, entries)) { _, which ->
                val chosen = entries[which]
                if (chosen.heading) return@setAdapter
                val current = text
                text = if (current.isBlank()) chosen.text else current.trimEnd() + " " + chosen.text
                focus()
            }
            .setNegativeButton(R.string.cancel, null)
        onEditChatReplies?.let { edit -> builder.setNeutralButton(R.string.quick_replies_edit_chat) { _, _ -> edit() } }
        builder.show()
    }

    /** True when files are attached; scheduling is for text only. */
    val hasAttachments: Boolean get() = attachments.isNotEmpty()

    private fun schedule() {
        val body = text.trim()
        when {
            hasAttachments -> say(activity.getString(R.string.schedule_text_only))
            body.isEmpty() -> say(activity.getString(R.string.schedule_type_first))
            else -> onSchedule?.invoke(body, subId)
        }
    }

    /** Empties the text box after the text was scheduled. */
    fun clearText() {
        ui.messageInput.setText("")
        updateCounter()
        updateSendButton()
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
        val room = MmsMedia.maxMessageSize(ctx, Sims.forMms(ctx, people(), subId)) - attachments.sumOf { it.data.size } - 2048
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
        if (oneOff) {
            // "Just this message": the next one goes from the person's own SIM again.
            oneOff = false
            manual = false
            subId = autoSim()
            updateSimButton()
        }
        ui.messageInput.setText("")
        attachments.clear()
        ui.attachments.removeAllViews()
        ui.attachments.visibility = View.GONE
        updateCounter()
        updateSendButton()
        ui.sendButton.announceForAccessibility(activity.getString(R.string.status_sending))
        com.naanumv.sms.util.InAppSounds.sent(activity)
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
