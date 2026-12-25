package com.naanumv.sms.ui

import android.content.Intent
import android.net.Uri
import android.provider.ContactsContract.CommonDataKinds.Phone
import android.view.KeyEvent
import android.view.View
import android.view.inputmethod.EditorInfo
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.widget.doAfterTextChanged
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.chip.Chip
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.naanumv.sms.R
import com.naanumv.sms.data.Contacts
import com.naanumv.sms.data.Groups
import com.naanumv.sms.data.Member
import com.naanumv.sms.databinding.LayoutRecipientsBinding
import com.naanumv.sms.util.Recipients
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Choosing people: type a name or number, pick from suggestions or the contacts app,
 * or add a saved group. Each person shows as a chip with a Remove button.
 * Create it in onCreate, as it registers for the contact picker's result.
 */
class RecipientPicker(
    private val activity: AppCompatActivity,
    private val ui: LayoutRecipientsBinding,
    suggestionsView: RecyclerView,
    allowGroups: Boolean,
) {
    private val recipients = LinkedHashMap<String, String>()
    private var searchJob: Job? = null
    private val suggestions = SimpleRowAdapter(activity.getString(R.string.action_add_recipient), { row ->
        add(row.key, row.title)
    })
    private val pickContact = activity.registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        result.data?.data?.let { readPicked(it) }
    }

    val members: List<Member> get() = recipients.map { Member(it.key, it.value) }
    val numbers: List<String> get() = recipients.keys.toList()
    val isEmpty: Boolean get() = recipients.isEmpty()

    init {
        suggestionsView.layoutManager = LinearLayoutManager(activity)
        suggestionsView.adapter = suggestions
        ui.recipientInput.doAfterTextChanged { search(it?.toString().orEmpty()) }
        ui.recipientInput.setOnEditorActionListener { _, actionId, event ->
            val enter = event?.keyCode == KeyEvent.KEYCODE_ENTER && event.action == KeyEvent.ACTION_DOWN
            if (actionId == EditorInfo.IME_ACTION_DONE || enter) {
                addTyped()
                true
            } else false
        }
        ui.pickContact.setOnClickListener { pickContact.launch(Intent(Intent.ACTION_PICK, Phone.CONTENT_URI)) }
        ui.pickGroup.visibility = if (allowGroups) View.VISIBLE else View.GONE
        ui.pickGroup.setOnClickListener { chooseGroup() }
    }

    fun focus() {
        ui.recipientInput.requestFocus()
    }

    /** Adds what is typed in the box when it is a phone number. */
    fun addTyped() {
        val typed = ui.recipientInput.text?.toString()?.trim().orEmpty()
        if (Recipients.looksLikeNumber(typed)) {
            add(typed, Contacts.displayName(activity, typed))
        } else if (typed.isNotEmpty()) {
            ui.recipientInput.announceForAccessibility(activity.getString(R.string.choose_from_list))
        }
    }

    fun add(number: String, name: String, announce: Boolean = true) {
        val key = number.trim()
        if (key.isEmpty() || recipients.containsKey(key)) return
        recipients[key] = name
        val chip = Chip(activity).apply {
            text = if (name == key) key else activity.getString(R.string.chip_text, name, key)
            isCloseIconVisible = true
            closeIconContentDescription = activity.getString(R.string.remove_recipient, name)
            setOnCloseIconClickListener { remove(key, this) }
        }
        ui.chips.addView(chip)
        ui.chips.visibility = View.VISIBLE
        ui.recipientInput.setText("")
        suggestions.submit(emptyList())
        if (announce) {
            ui.recipientInput.announceForAccessibility(
                activity.getString(R.string.recipient_added, name) + " " + countText()
            )
        }
    }

    private fun countText(): String =
        activity.resources.getQuantityString(R.plurals.recipient_count, recipients.size, recipients.size)

    private fun remove(key: String, chip: Chip) {
        val name = recipients.remove(key) ?: key
        ui.chips.removeView(chip)
        if (recipients.isEmpty()) ui.chips.visibility = View.GONE
        ui.recipientInput.requestFocus()
        ui.recipientInput.announceForAccessibility(activity.getString(R.string.recipient_removed, name))
    }

    private fun search(text: String) {
        searchJob?.cancel()
        if (text.isBlank()) {
            suggestions.submit(emptyList())
            return
        }
        val ctx = activity.applicationContext
        searchJob = activity.lifecycleScope.launch {
            delay(200)
            val rows = withContext(Dispatchers.IO) {
                Contacts.search(ctx, text).map {
                    SimpleRow(
                        key = it.number,
                        title = it.name,
                        text = ctx.getString(R.string.suggestion_line, it.label, it.number),
                        time = "",
                        photoUri = it.photoUri,
                        description = ctx.getString(R.string.suggestion_spoken, it.name, it.label, it.number),
                    )
                }
            }
            suggestions.submit(rows)
        }
    }

    private fun readPicked(uri: Uri) {
        try {
            activity.contentResolver.query(uri, arrayOf(Phone.NUMBER, Phone.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    val number = c.getString(0) ?: return
                    add(number, c.getString(1) ?: number)
                }
            }
        } catch (e: Exception) {
            Toast.makeText(activity, R.string.contact_not_read, Toast.LENGTH_SHORT).show()
        }
    }

    private fun chooseGroup() {
        val groups = Groups.all(activity)
        if (groups.isEmpty()) {
            MaterialAlertDialogBuilder(activity)
                .setTitle(R.string.groups)
                .setMessage(R.string.no_groups_yet)
                .setPositiveButton(R.string.ok, null)
                .show()
            return
        }
        val labels = groups.map {
            activity.getString(
                R.string.group_choice, it.name,
                activity.resources.getQuantityString(R.plurals.people_count, it.members.size, it.members.size)
            )
        }.toTypedArray()
        MaterialAlertDialogBuilder(activity)
            .setTitle(R.string.add_group)
            .setItems(labels) { _, which ->
                val group = groups[which]
                group.members.forEach { add(it.number, it.name, announce = false) }
                ui.recipientInput.announceForAccessibility(
                    activity.getString(R.string.group_added, group.name) + " " + countText()
                )
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }
}
