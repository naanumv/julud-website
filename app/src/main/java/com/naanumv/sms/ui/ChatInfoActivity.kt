package com.naanumv.sms.ui

import com.naanumv.sms.data.ChatQuickReplies
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.provider.ContactsContract
import android.widget.Toast
import androidx.lifecycle.lifecycleScope
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.naanumv.sms.R
import com.naanumv.sms.data.Contacts
import com.naanumv.sms.data.Sim
import com.naanumv.sms.data.Sims
import com.naanumv.sms.data.SmsRepository
import com.naanumv.sms.data.Spam
import com.naanumv.sms.databinding.ActivityPageBinding
import com.naanumv.sms.notify.ChatAlerts
import com.naanumv.sms.util.Prefs
import com.naanumv.sms.util.TextTools
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * A chat's profile, opened from its title: Call, the contact card, this chat's notification sound
 * (the same exception list as Settings > Notifications) and the SIM saved for each person.
 */
class ChatInfoActivity : BaseActivity() {
    companion object {
        private const val EXTRA_PEOPLE = "people"

        fun intent(context: Context, people: List<String>): Intent =
            Intent(context, ChatInfoActivity::class.java).putExtra(EXTRA_PEOPLE, people.toTypedArray())
    }

    private lateinit var binding: ActivityPageBinding
    private lateinit var page: Page
    private lateinit var caller: Caller
    private var people: List<String> = emptyList()
    private var name = ""
    private var contactUri: android.net.Uri? = null

    /** Messages in this chat: all, sent and received. */
    private var counts: Triple<Int, Int, Int>? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityPageBinding.inflate(layoutInflater)
        setContentView(binding.root)
        binding.toolbar.setNavigationOnClickListener { finish() }
        page = Page(binding.content)
        caller = Caller(this)
        people = intent.getStringArrayExtra(EXTRA_PEOPLE).orEmpty().toList()
        if (people.isEmpty()) finish()
    }

    override fun onResume() {
        super.onResume()
        val ctx = applicationContext
        lifecycleScope.launch {
            val (title, uri) = withContext(Dispatchers.IO) {
                if (people.size > 1) Contacts.groupName(ctx, people) to null
                else Contacts.lookup(ctx, people[0]).let { (it.name ?: people[0]) to it.lookupUri }
            }
            counts = withContext(Dispatchers.IO) {
                val thread = if (people.size == 1) SmsRepository.threadIdFor(ctx, people[0])
                else SmsRepository.threadIdFor(ctx, people.toSet())
                val all = if (thread >= 0) SmsRepository.messages(ctx, thread) else emptyList()
                val received = all.count { it.isIncoming }
                Triple(all.size, all.size - received, received)
            }
            name = title
            contactUri = uri
            build()
        }
    }

    private val single get() = people.size == 1
    private val canCall get() = single && !TextTools.isNamedSender(people[0])

    /** The same choices as the TalkBack actions, for a tap: Edit, Move up, Move down, Delete. */
    private fun chooseAction(title: String, actions: List<Pair<String, () -> Unit>>) {
        MaterialAlertDialogBuilder(this)
            .setTitle(title)
            .setItems(actions.map { it.first }.toTypedArray()) { _, which -> actions[which].second() }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    /** Adds a quick reply ([index] -1) or edits one, in a text box. */
    private fun editQuickReply(replies: List<String>, index: Int) {
        val box = com.google.android.material.textfield.TextInputLayout(this).apply {
            hint = getString(R.string.quick_reply_hint)
            val pad = (20 * resources.displayMetrics.density).toInt()
            setPadding(pad, pad / 2, pad, 0)
        }
        val input = com.google.android.material.textfield.TextInputEditText(box.context).apply {
            setText(replies.getOrNull(index).orEmpty())
            minHeight = (48 * resources.displayMetrics.density).toInt()
        }
        box.addView(input)
        MaterialAlertDialogBuilder(this)
            .setTitle(if (index < 0) R.string.quick_reply_add else R.string.quick_reply_edit)
            .setView(box)
            .setPositiveButton(R.string.save) { _, _ ->
                val text = input.text?.toString()?.trim().orEmpty()
                if (text.isEmpty()) return@setPositiveButton
                val list = replies.toMutableList()
                if (index < 0) list.add(text) else list[index] = text
                ChatQuickReplies.set(this, people, list)
                binding.root.announceForAccessibility(getString(R.string.quick_reply_saved))
                build()
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
        input.requestFocus()
    }

    private fun moveQuickReply(replies: List<String>, index: Int, by: Int) {
        val list = replies.toMutableList()
        val to = index + by
        if (to !in list.indices) return
        list.add(to, list.removeAt(index))
        ChatQuickReplies.set(this, people, list)
        binding.root.announceForAccessibility(getString(if (by < 0) R.string.move_up else R.string.move_down) + ": " + list[to])
        build()
    }

    private fun removeQuickReply(replies: List<String>, index: Int) {
        ChatQuickReplies.set(this, people, replies.filterIndexed { i, _ -> i != index })
        binding.root.announceForAccessibility(getString(R.string.quick_reply_removed))
        build()
    }

    private fun build() {
        binding.toolbar.title = name
        binding.toolbar.subtitle = if (single) people[0].takeIf { it != name }
        else resources.getQuantityString(R.plurals.people_count, people.size, people.size)
        title = getString(R.string.profile_title, name)
        page.clear()
        // "245 messages: 120 sent, 125 received", read as one sentence.
        counts?.let { (all, sent, received) ->
            page.note(resources.getQuantityString(R.plurals.chat_stats, all, all, sent, received))
        }

        if (canCall) {
            page.button(getString(R.string.call_person, name), R.drawable.ic_call) { caller.call(people[0]) }
            page.button(
                getString(if (contactUri != null) R.string.open_contact else R.string.add_contact), R.drawable.ic_person, tonal = true,
            ) { openContact() }
        }

        // Notifications: this chat follows its type, or is an exception.
        val type = ChatAlerts.typeOf(people)
        val rule = ChatAlerts.find(this, people)
        page.heading(getString(R.string.notifications))
        page.row(
            getString(R.string.notify_this_chat),
            rule?.let { NotificationSettingsActivity.describe(this, it) }
                ?: getString(R.string.notify_follows, getString(type.title), ChatAlerts.soundName(this, type.channel)),
            getString(R.string.action_change),
        ) { chooseNotification(type, rule) }
        rule?.takeIf { it.mode == ChatAlerts.Mode.OWN_SOUND }?.let { own ->
            page.row(getString(R.string.notify_sound), ChatAlerts.soundName(this, own.ownChannel), getString(R.string.notify_change_sound)) {
                startActivity(SoundPickerActivity.intent(this, own.ownChannel, getString(R.string.sound_for, own.name)))
            }
        }

        // Quick replies that belong to this chat: shown first when Quick replies is tapped here.
        val replies = ChatQuickReplies.get(this, people)
        page.heading(getString(R.string.quick_replies_this_chat))
        page.note(getString(R.string.quick_replies_chat_note))
        replies.forEachIndexed { i, reply ->
            val actions = mutableListOf(getString(R.string.quick_reply_edit) to { editQuickReply(replies, i) })
            if (i > 0) actions.add(getString(R.string.move_up) to { moveQuickReply(replies, i, -1) })
            if (i < replies.size - 1) actions.add(getString(R.string.move_down) to { moveQuickReply(replies, i, 1) })
            actions.add(getString(R.string.delete) to { removeQuickReply(replies, i) })
            page.row(reply, null, getString(R.string.action_person_options), actions) { chooseAction(reply, actions) }
        }
        page.button(getString(R.string.quick_reply_add), R.drawable.ic_add, tonal = true) { editQuickReply(replies, -1) }

        // Spam: chosen only by the person; nothing is deleted.
        val spamEntry = Spam.find(this, people)
        val asNumber = single && !TextTools.isNamedSender(people[0])
        page.heading(getString(R.string.spam_section))
        page.row(
            getString(
                when {
                    spamEntry != null && asNumber -> R.string.unblock_number
                    spamEntry != null -> R.string.not_spam
                    asNumber -> R.string.block_number
                    else -> R.string.move_to_spam
                }
            ),
            getString(if (spamEntry != null) R.string.spam_in_summary else R.string.spam_out_summary),
            getString(R.string.action_change),
        ) { toggleSpam(spamEntry, asNumber) }

        // SIM: one person's saved SIM, or each person's in a group.
        val sims = Sims.active(this)
        if (sims.size > 1) {
            page.heading(getString(if (single) R.string.sim_section_one else R.string.sim_section_people))
            if (single) {
                page.row(getString(R.string.sim_for_person), simSummary(people[0], sims), getString(R.string.action_change)) {
                    chooseSim(people[0], name, sims)
                }
            } else {
                page.note(getString(R.string.sim_group_note))
            }
        }
        if (!single) {
            if (sims.size <= 1) page.heading(getString(R.string.sim_section_people))
            people.forEach { number ->
                val person = Contacts.displayName(this, number)
                val summary = listOfNotNull(number.takeIf { it != person }, if (sims.size > 1) simSummary(number, sims) else null).joinToString(" · ")
                val actions = mutableListOf<Pair<String, () -> Unit>>(
                    getString(R.string.open_chat) to { openChat(number) },
                )
                if (!TextTools.isNamedSender(number)) actions.add(getString(R.string.call_person, person) to { caller.call(number) })
                if (sims.size > 1) actions.add(getString(R.string.sim_for_person) to { chooseSim(number, person, sims) })
                page.row(person, summary, getString(R.string.action_person_options), actions) {
                    MaterialAlertDialogBuilder(this)
                        .setTitle(person)
                        .setItems(actions.map { it.first }.toTypedArray()) { _, which -> actions[which].second() }
                        .setNegativeButton(R.string.cancel, null)
                        .show()
                }
            }
        }
    }

    /** "SIM 1 (Dhiraagu), saved" or "Default: SIM 2 (Ooredoo)". */
    private fun simSummary(number: String, sims: List<Sim>): String {
        val saved = Sims.savedFor(this, number, sims)
        if (saved != null) return getString(R.string.sim_saved_summary, saved.label(this))
        val def = sims.firstOrNull { it.subId == Sims.defaultSim(this, sims) }
        return getString(R.string.sim_default_summary, def?.label(this) ?: getString(R.string.sim_phone_default))
    }

    private fun chooseSim(number: String, person: String, sims: List<Sim>) {
        val labels = listOf(getString(R.string.sim_use_default)) + sims.map { it.label(this) }
        val current = Sims.savedFor(this, number, sims)?.let { s -> sims.indexOf(s) + 1 } ?: 0
        MaterialAlertDialogBuilder(this)
            .setTitle(getString(R.string.sim_for_name, person))
            .setSingleChoiceItems(labels.toTypedArray(), current) { dialog, which ->
                dialog.dismiss()
                Prefs.setPersonSim(this, number, if (which == 0) -1 else sims[which - 1].subId)
                binding.root.announceForAccessibility(getString(R.string.sim_saved_for, labels[which], person))
                build()
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun chooseNotification(type: ChatAlerts.Type, rule: ChatAlerts.ChatRule?) {
        val modes = ChatAlerts.Mode.entries
        val labels = listOf(getString(R.string.notify_follow_type, getString(type.title))) + modes.map { getString(it.label) }
        val current = rule?.let { modes.indexOf(it.mode) + 1 } ?: 0
        MaterialAlertDialogBuilder(this)
            .setTitle(getString(R.string.notify_for_name, name))
            .setSingleChoiceItems(labels.toTypedArray(), current) { dialog, which ->
                dialog.dismiss()
                if (which == 0) {
                    rule?.let { ChatAlerts.remove(this, it.key) }
                } else {
                    val saved = ChatAlerts.set(this, people, name, modes[which - 1])
                    if (saved.mode == ChatAlerts.Mode.OWN_SOUND)
                        startActivity(SoundPickerActivity.intent(this, saved.ownChannel, getString(R.string.sound_for, saved.name)))
                }
                binding.root.announceForAccessibility(getString(R.string.notify_saved, name, labels[which]))
                build()
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun toggleSpam(entry: Spam.Entry?, asNumber: Boolean) {
        if (entry != null) {
            Spam.remove(this, entry.key)
            binding.root.announceForAccessibility(resources.getQuantityString(R.plurals.back_from_spam, 1, 1))
            build()
            return
        }
        MaterialAlertDialogBuilder(this)
            .setTitle(getString(if (asNumber) R.string.block_confirm else R.string.spam_confirm_one, name))
            .setMessage(if (contactUri != null) R.string.spam_confirm_contact else R.string.spam_confirm_text)
            .setPositiveButton(if (asNumber) R.string.block_number else R.string.move_to_spam) { _, _ ->
                Spam.add(this, people, name, blocked = asNumber)
                binding.root.announceForAccessibility(
                    if (asNumber) getString(R.string.blocked_done, name) else resources.getQuantityString(R.plurals.moved_to_spam, 1, 1)
                )
                build()
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }


    private fun openChat(number: String) {
        val ctx = applicationContext
        lifecycleScope.launch {
            val thread = withContext(Dispatchers.IO) { SmsRepository.threadIdFor(ctx, number) }
            startActivity(ConversationActivity.intent(ctx, thread, number))
        }
    }

    private fun openContact() = open(
        contactUri?.let { Intent(Intent.ACTION_VIEW, it) }
            ?: Intent(Intent.ACTION_INSERT_OR_EDIT)
                .setType(ContactsContract.Contacts.CONTENT_ITEM_TYPE)
                .putExtra(ContactsContract.Intents.Insert.PHONE, people[0])
    )

    private fun open(intent: Intent) {
        try {
            startActivity(intent)
        } catch (e: ActivityNotFoundException) {
            Toast.makeText(this, R.string.no_app_for_this, Toast.LENGTH_SHORT).show()
        }
    }
}
