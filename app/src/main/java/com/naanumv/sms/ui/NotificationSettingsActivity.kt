package com.naanumv.sms.ui

import com.naanumv.sms.util.Prefs
import android.content.ActivityNotFoundException
import android.content.Context
import android.os.Bundle
import android.widget.Toast
import androidx.lifecycle.lifecycleScope
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.naanumv.sms.R
import com.naanumv.sms.data.Contacts
import com.naanumv.sms.data.SmsRepository
import com.naanumv.sms.databinding.ActivityPageBinding
import com.naanumv.sms.notify.ChatAlerts
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Settings > Notifications, Telegram style: Personal chats, Groups and Service messages, each with
 * its own sound and an Exceptions list. An exception is one chat with its own sound, silent or off.
 */
class NotificationSettingsActivity : BaseActivity() {
    private lateinit var binding: ActivityPageBinding
    private lateinit var page: Page
    private var addingTo: ChatAlerts.Type? = null

    private val pickContacts = registerForActivityResult(ContactPickerActivity.Pick()) { picked ->
        if (addingTo != null && !picked.isNullOrEmpty()) {
            chooseMode(picked.map { listOf(it.number) to it.name }, current = null)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityPageBinding.inflate(layoutInflater)
        setContentView(binding.root)
        binding.toolbar.setTitle(R.string.notifications)
        binding.toolbar.setNavigationOnClickListener { finish() }
        page = Page(binding.content)
    }

    override fun onResume() {
        super.onResume()
        build()
    }

    private fun build() {
        page.clear()
        page.note(getString(R.string.notify_intro))
        ChatAlerts.Type.entries.forEach { type ->
            val typeName = getString(type.title)
            page.heading(typeName)
            page.row(
                getString(R.string.notify_sound_row),
                ChatAlerts.soundName(this, type.channel),
                getString(R.string.notify_change_sound),
            ) { openChannel(type.channel) }
            val rules = ChatAlerts.of(this, type)
            page.row(
                getString(R.string.notify_exceptions),
                if (rules.isEmpty()) getString(R.string.notify_no_exceptions)
                else resources.getQuantityString(R.plurals.notify_exception_count, rules.size, rules.size),
            )
            rules.forEach { rule ->
                page.row(
                    rule.name,
                    describe(this, rule),
                    getString(R.string.action_change),
                    actions = listOf(getString(R.string.notify_remove_exception) to { remove(rule) }),
                ) { editRule(rule) }
            }
            page.button(getString(R.string.notify_add_exception), R.drawable.ic_add, tonal = true) { addException(type) }
        }
        // Feedback inside the app, both on by default.
        page.heading(getString(R.string.feedback_section))
        switch(getString(R.string.pref_in_app_sounds), getString(R.string.pref_in_app_sounds_summary), Prefs.inAppSounds(this)) {
            Prefs.setInAppSounds(this, it)
        }
        switch(getString(R.string.pref_vibration), getString(R.string.pref_vibration_summary), Prefs.vibration(this)) {
            Prefs.setVibration(this, it)
        }
    }

    /** A switch row: TalkBack reads its name, "switch" and on or off; the line under it explains it. */
    private fun switch(title: String, summary: String, on: Boolean, onChange: (Boolean) -> Unit) {
        val view = com.google.android.material.materialswitch.MaterialSwitch(this).apply {
            text = title
            isChecked = on
            minHeight = (56 * resources.displayMetrics.density).toInt()
            val pad = (16 * resources.displayMetrics.density).toInt()
            setPadding(pad, 0, pad, 0)
            setTextAppearance(com.google.android.material.R.style.TextAppearance_Material3_BodyLarge)
            setOnCheckedChangeListener { _, checked -> onChange(checked) }
        }
        page.addView(view)
        page.note(summary)
    }

    private fun openChannel(channel: String) {
        try {
            startActivity(ChatAlerts.settingsIntent(this, channel))
        } catch (e: ActivityNotFoundException) {
            Toast.makeText(this, R.string.no_app_for_this, Toast.LENGTH_SHORT).show()
        }
    }

    /** Personal: pick from contacts or recent chats. Groups and service: pick from chats of that type. */
    private fun addException(type: ChatAlerts.Type) {
        addingTo = type
        val ctx = applicationContext
        lifecycleScope.launch {
            val chats = withContext(Dispatchers.IO) {
                val recipients = SmsRepository.threadRecipients(ctx)
                val taken = ChatAlerts.all(ctx).map { it.key }.toSet()
                SmsRepository.conversations(ctx).mapNotNull { c ->
                    val people = recipients[c.threadId].orEmpty().ifEmpty { listOf(c.address) }
                    if (ChatAlerts.typeOf(people) != type || ChatAlerts.keyOf(people) in taken) null
                    else people to (if (people.size > 1) Contacts.groupName(ctx, people) else Contacts.displayName(ctx, people[0]))
                }.distinctBy { ChatAlerts.keyOf(it.first) }
            }
            val fromContacts = type == ChatAlerts.Type.PERSONAL
            val labels = (if (fromContacts) listOf(getString(R.string.notify_from_contacts)) else emptyList()) + chats.map { it.second }
            if (labels.isEmpty()) {
                MaterialAlertDialogBuilder(this@NotificationSettingsActivity)
                    .setTitle(R.string.notify_add_exception)
                    .setMessage(getString(R.string.notify_no_chats, getString(type.title)))
                    .setPositiveButton(R.string.ok, null)
                    .show()
                return@launch
            }
            MaterialAlertDialogBuilder(this@NotificationSettingsActivity)
                .setTitle(getString(R.string.notify_add_to, getString(type.title)))
                .setItems(labels.toTypedArray()) { _, which ->
                    if (fromContacts && which == 0) pickContacts.launch(emptyList())
                    else chooseMode(listOf(chats[which - if (fromContacts) 1 else 0]), current = null)
                }
                .setNegativeButton(R.string.cancel, null)
                .show()
        }
    }

    private fun editRule(rule: ChatAlerts.ChatRule) {
        val options = mutableListOf<Pair<String, () -> Unit>>()
        if (rule.mode == ChatAlerts.Mode.OWN_SOUND) options.add(getString(R.string.notify_change_own_sound) to { openChannel(rule.ownChannel) })
        options.add(getString(R.string.notify_change_mode) to { chooseMode(listOf(rule.addresses to rule.name), rule.mode) })
        options.add(getString(R.string.notify_remove_exception) to { remove(rule) })
        MaterialAlertDialogBuilder(this)
            .setTitle(rule.name)
            .setItems(options.map { it.first }.toTypedArray()) { _, which -> options[which].second() }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    /** Own sound, silent or off, for one or more chats. Own sound opens the phone's sound picker. */
    private fun chooseMode(chats: List<Pair<List<String>, String>>, current: ChatAlerts.Mode?) {
        val modes = ChatAlerts.Mode.entries
        val title = chats.singleOrNull()?.second ?: resources.getQuantityString(R.plurals.people_count, chats.size, chats.size)
        MaterialAlertDialogBuilder(this)
            .setTitle(title)
            .setSingleChoiceItems(modes.map { getString(it.label) }.toTypedArray(), current?.let { modes.indexOf(it) } ?: -1) { dialog, which ->
                dialog.dismiss()
                val mode = modes[which]
                val saved = chats.map { (people, name) -> ChatAlerts.set(this, people, name, mode) }
                binding.root.announceForAccessibility(getString(R.string.notify_saved, title, getString(mode.label)))
                if (mode == ChatAlerts.Mode.OWN_SOUND && saved.size == 1) openChannel(saved[0].ownChannel)
                else build()
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun remove(rule: ChatAlerts.ChatRule) {
        ChatAlerts.remove(this, rule.key)
        binding.root.announceForAccessibility(getString(R.string.notify_removed, rule.name, getString(rule.type.title)))
        build()
    }

    companion object {
        /** "Own sound: Chime", "Silent" or "Off". */
        fun describe(context: Context, rule: ChatAlerts.ChatRule): String = when (rule.mode) {
            ChatAlerts.Mode.OWN_SOUND -> context.getString(R.string.notify_own_sound_is, ChatAlerts.soundName(context, rule.ownChannel))
            else -> context.getString(rule.mode.label)
        }
    }
}
