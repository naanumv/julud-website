package com.naanumv.sms.ui

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.widget.Toast
import androidx.core.content.IntentCompat
import androidx.lifecycle.lifecycleScope
import com.naanumv.sms.R
import com.naanumv.sms.data.Contacts
import com.naanumv.sms.data.SmsRepository
import com.naanumv.sms.databinding.ActivityComposeBinding
import com.naanumv.sms.mms.MmsPart
import com.naanumv.sms.mms.MmsTransport
import com.naanumv.sms.send.SmsSender
import com.naanumv.sms.util.DocumentText
import com.naanumv.sms.util.Prefs
import com.naanumv.sms.util.Recipients
import com.naanumv.sms.util.SegmentCounter
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * New message to one or more people or saved groups; each person gets their own SMS.
 * Also opens for sms: links, shared text and links, and shared or opened TXT, Word (.docx)
 * and OpenDocument (.odt) files, putting the words in the message box.
 */
class ComposeActivity : BaseActivity() {
    private lateinit var binding: ActivityComposeBinding
    private lateinit var composer: ComposerController
    private lateinit var picker: RecipientPicker

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityComposeBinding.inflate(layoutInflater)
        setContentView(binding.root)

        binding.toolbar.setNavigationOnClickListener { finish() }
        picker = RecipientPicker(this, binding.recipients, binding.suggestions, allowGroups = true)
        composer = ComposerController(this, binding.composer, { null }) { text, subId, files -> sendNow(text, subId, files) }
        if (savedInstanceState == null) handleIntent(intent)
    }

    override fun onStart() {
        super.onStart()
        composer.refresh()
    }

    private fun handleIntent(intent: Intent) {
        var body: String? = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()
            ?: intent.getStringExtra("sms_body")
        val files = ArrayList<Uri>()
        when (intent.action) {
            Intent.ACTION_SEND ->
                IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java)?.let { files.add(it) }
            Intent.ACTION_SEND_MULTIPLE ->
                IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri::class.java)?.let { files.addAll(it) }
        }
        intent.data?.let { data ->
            when (data.scheme) {
                "sms", "smsto", "mms", "mmsto" -> {
                    Recipients.fromUri(data).forEach { picker.add(it, Contacts.displayName(this, it), announce = false) }
                    body = Recipients.bodyFromUri(data) ?: body
                }
                "content", "file" -> files.add(data)
            }
        }
        if (!body.isNullOrEmpty()) composer.text = body.orEmpty()
        if (files.isNotEmpty()) readFiles(files, intent.type, body.orEmpty())
        if (picker.isEmpty) picker.focus() else composer.focus()
    }

    /** Reads the words out of shared or opened files and puts them in the message box. */
    private fun readFiles(files: List<Uri>, type: String?, existing: String) {
        val ctx = applicationContext
        lifecycleScope.launch {
            val texts = withContext(Dispatchers.IO) { files.map { DocumentText.read(ctx, it, type) } }
            val read = texts.filterNotNull().filter { it.isNotBlank() }
            if (read.isEmpty()) {
                val msg = getString(R.string.file_not_supported)
                Toast.makeText(ctx, msg, Toast.LENGTH_LONG).show()
                binding.root.announceForAccessibility(msg)
                return@launch
            }
            val all = (listOf(existing).filter { it.isNotBlank() } + read).joinToString("\n\n")
                .take(DocumentText.MAX_CHARS)
            composer.text = all
            val parts = SegmentCounter.count(all).parts
            var said = resources.getQuantityString(R.plurals.file_text_added, parts, all.length, parts)
            if (read.size < files.size) said += " " + getString(R.string.some_files_skipped)
            binding.root.announceForAccessibility(said)
            Toast.makeText(ctx, said, Toast.LENGTH_LONG).show()
        }
    }

    /** Each person gets their own SMS, or their own MMS when there are attachments. */
    private fun sendNow(text: String, subId: Int, files: List<MmsPart>): Boolean {
        picker.addTyped()
        if (picker.isEmpty) {
            picker.focus()
            binding.root.announceForAccessibility(getString(R.string.add_recipient_first))
            Toast.makeText(this, R.string.add_recipient_first, Toast.LENGTH_SHORT).show()
            return false
        }
        val list = picker.numbers
        val ctx = applicationContext
        lifecycleScope.launch {
            val thread = withContext(Dispatchers.IO) {
                if (files.isEmpty()) SmsSender.send(ctx, list, text, subId)
                else list.forEach { MmsTransport.send(ctx, listOf(it), text, files, subId) }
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
