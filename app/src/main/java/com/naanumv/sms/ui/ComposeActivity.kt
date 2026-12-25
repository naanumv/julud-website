package com.naanumv.sms.ui

import android.content.Intent
import android.net.Uri
import android.os.Bundle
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
import com.google.android.material.chip.Chip
import com.naanumv.sms.R
import com.naanumv.sms.data.Contacts
import com.naanumv.sms.data.SmsRepository
import com.naanumv.sms.databinding.ActivityComposeBinding
import com.naanumv.sms.send.SmsSender
import com.naanumv.sms.util.Prefs
import com.naanumv.sms.util.Recipients
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * New message to one or more people. With several people, each gets their own SMS
 * (their replies come back in separate conversations).
 */
class ComposeActivity : AppCompatActivity() {
    private lateinit var binding: ActivityComposeBinding
    private lateinit var composer: ComposerController
    private val recipients = LinkedHashMap<String, String>()
    private var searchJob: Job? = null
    private lateinit var suggestions: SimpleRowAdapter

    private val pickContact = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        result.data?.data?.let { readPicked(it) }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityComposeBinding.inflate(layoutInflater)
        setContentView(binding.root)

        binding.toolbar.setNavigationOnClickListener { finish() }
        suggestions = SimpleRowAdapter(getString(R.string.action_add_recipient)) { row ->
            addRecipient(row.key, row.title)
        }
        binding.suggestions.layoutManager = LinearLayoutManager(this)
        binding.suggestions.adapter = suggestions
        composer = ComposerController(this, binding.composer, { null }) { text, subId -> sendNow(text, subId) }

        binding.recipientInput.doAfterTextChanged { searchContacts(it?.toString().orEmpty()) }
        binding.recipientInput.setOnEditorActionListener { _, actionId, event ->
            val enter = event?.keyCode == KeyEvent.KEYCODE_ENTER && event.action == KeyEvent.ACTION_DOWN
            if (actionId == EditorInfo.IME_ACTION_DONE || enter) {
                addTyped()
                true
            } else false
        }
        binding.pickContact.setOnClickListener {
            pickContact.launch(Intent(Intent.ACTION_PICK, Phone.CONTENT_URI))
        }

        handleIntent(intent)
    }

    override fun onStart() {
        super.onStart()
        composer.refreshSims()
    }

    private fun handleIntent(intent: Intent) {
        var body: String? = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString() ?: intent.getStringExtra("sms_body")
        val data: Uri? = intent.data
        if (data != null) {
            Recipients.fromUri(data).forEach { addRecipient(it, Contacts.displayName(this, it), announce = false) }
            body = Recipients.bodyFromUri(data) ?: body
        }
        if (!body.isNullOrEmpty()) composer.text = body
        if (recipients.isEmpty()) binding.recipientInput.requestFocus() else composer.focus()
    }

    private fun searchContacts(text: String) {
        searchJob?.cancel()
        if (text.isBlank()) {
            suggestions.submit(emptyList())
            return
        }
        val ctx = applicationContext
        searchJob = lifecycleScope.launch {
            delay(200)
            val rows = withContext(Dispatchers.IO) {
                Contacts.search(ctx, text).map {
                    SimpleRow(
                        key = it.number,
                        title = it.name,
                        text = getString(R.string.suggestion_line, it.label, it.number),
                        time = "",
                        photoUri = it.photoUri,
                        description = getString(R.string.suggestion_spoken, it.name, it.label, it.number),
                    )
                }
            }
            suggestions.submit(rows)
        }
    }

    private fun addTyped() {
        val typed = binding.recipientInput.text?.toString()?.trim().orEmpty()
        if (Recipients.looksLikeNumber(typed)) {
            addRecipient(typed, Contacts.displayName(this, typed))
        } else if (typed.isNotEmpty()) {
            binding.recipientInput.announceForAccessibility(getString(R.string.choose_from_list))
        }
    }

    private fun addRecipient(number: String, name: String, announce: Boolean = true) {
        val key = number.trim()
        if (key.isEmpty() || recipients.containsKey(key)) return
        recipients[key] = name
        val chip = Chip(this).apply {
            text = if (name == key) key else getString(R.string.chip_text, name, key)
            isCloseIconVisible = true
            closeIconContentDescription = getString(R.string.remove_recipient, name)
            setOnCloseIconClickListener { removeRecipient(key, this) }
        }
        binding.chips.addView(chip)
        binding.chips.visibility = View.VISIBLE
        binding.recipientInput.setText("")
        suggestions.submit(emptyList())
        if (announce) {
            binding.recipientInput.announceForAccessibility(
                getString(R.string.recipient_added, name) + " " +
                    resources.getQuantityString(R.plurals.recipient_count, recipients.size, recipients.size)
            )
        }
    }

    private fun removeRecipient(key: String, chip: Chip) {
        val name = recipients.remove(key) ?: key
        binding.chips.removeView(chip)
        if (recipients.isEmpty()) binding.chips.visibility = View.GONE
        binding.recipientInput.requestFocus()
        binding.recipientInput.announceForAccessibility(getString(R.string.recipient_removed, name))
    }

    private fun readPicked(uri: Uri) {
        try {
            contentResolver.query(uri, arrayOf(Phone.NUMBER, Phone.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    val number = c.getString(0) ?: return
                    addRecipient(number, c.getString(1) ?: number)
                }
            }
        } catch (e: Exception) {
            Toast.makeText(this, R.string.contact_not_read, Toast.LENGTH_SHORT).show()
        }
    }

    private fun sendNow(text: String, subId: Int): Boolean {
        addTyped()
        if (recipients.isEmpty()) {
            binding.recipientInput.requestFocus()
            binding.recipientInput.announceForAccessibility(getString(R.string.add_recipient_first))
            Toast.makeText(this, R.string.add_recipient_first, Toast.LENGTH_SHORT).show()
            return false
        }
        val list = recipients.keys.toList()
        val ctx = applicationContext
        lifecycleScope.launch {
            val thread = withContext(Dispatchers.IO) {
                SmsSender.send(ctx, list, text, subId)
                if (list.size == 1) SmsRepository.threadIdFor(ctx, list[0]) else -1L
            }
            if (thread >= 0) {
                Prefs.setThreadSim(ctx, thread, subId)
                startActivity(ConversationActivity.intent(ctx, thread, list[0]))
            } else {
                Toast.makeText(
                    ctx, resources.getQuantityString(R.plurals.sent_to_many, list.size, list.size), Toast.LENGTH_LONG
                ).show()
            }
            finish()
        }
        return true
    }
}
