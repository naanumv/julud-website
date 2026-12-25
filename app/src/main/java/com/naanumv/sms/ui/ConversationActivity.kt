package com.naanumv.sms.ui

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.database.ContentObserver
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.ContactsContract
import android.provider.Telephony
import android.view.MenuItem
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.naanumv.sms.R
import com.naanumv.sms.data.ContactInfo
import com.naanumv.sms.data.Contacts
import com.naanumv.sms.data.Message
import com.naanumv.sms.data.MessageState
import com.naanumv.sms.data.Sims
import com.naanumv.sms.data.SmsRepository
import com.naanumv.sms.databinding.ActivityConversationBinding
import com.naanumv.sms.notify.Notifier
import com.naanumv.sms.send.SmsSender
import com.naanumv.sms.util.Format
import com.naanumv.sms.util.Prefs
import com.naanumv.sms.util.SegmentCounter
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** One conversation: its messages, and the bar to write back. */
class ConversationActivity : AppCompatActivity(), MessageAdapter.Listener {
    companion object {
        private const val EXTRA_THREAD = "thread_id"
        private const val EXTRA_ADDRESS = "address"

        /** The conversation on screen, so new messages there are read out instead of notified. */
        @Volatile
        var visibleThreadId: Long = -1L

        fun intent(context: Context, threadId: Long, address: String): Intent =
            Intent(context, ConversationActivity::class.java)
                .putExtra(EXTRA_THREAD, threadId)
                .putExtra(EXTRA_ADDRESS, address)
    }

    private lateinit var binding: ActivityConversationBinding
    private lateinit var composer: ComposerController
    private val adapter = MessageAdapter(this)
    private val handler = Handler(Looper.getMainLooper())
    private val reloadTask = Runnable { reload() }
    private var loadJob: Job? = null

    private var threadId = -1L
    private var address = ""
    private var contact = ContactInfo(null, null, null)
    private var name = ""

    private val knownStates = HashMap<Long, MessageState>()
    private var loadedOnce = false
    private var isResumedNow = false
    private var inSelection = false

    private val observer = object : ContentObserver(handler) {
        override fun onChange(selfChange: Boolean) {
            handler.removeCallbacks(reloadTask)
            handler.postDelayed(reloadTask, 250)
        }
    }

    private val roleLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { }

    private val backCallback = object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() = clearSelection()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityConversationBinding.inflate(layoutInflater)
        setContentView(binding.root)

        threadId = intent.getLongExtra(EXTRA_THREAD, -1L)
        address = intent.getStringExtra(EXTRA_ADDRESS).orEmpty()
        if (threadId < 0 && address.isNotEmpty()) threadId = SmsRepository.threadIdFor(this, address)
        name = address

        binding.list.layoutManager = LinearLayoutManager(this).apply { stackFromEnd = true }
        binding.list.adapter = adapter
        composer = ComposerController(this, binding.composer, { threadId.takeIf { it >= 0 } }) { text, subId ->
            send(text, subId)
        }
        onBackPressedDispatcher.addCallback(this, backCallback)
        showNormalToolbar()
        updateTitle()
    }

    override fun onStart() {
        super.onStart()
        contentResolver.registerContentObserver(Telephony.Sms.CONTENT_URI, true, observer)
        composer.refreshSims()
        reload()
    }

    override fun onResume() {
        super.onResume()
        visibleThreadId = threadId
        isResumedNow = true
        markRead()
    }

    override fun onPause() {
        super.onPause()
        visibleThreadId = -1L
        isResumedNow = false
    }

    override fun onStop() {
        super.onStop()
        contentResolver.unregisterContentObserver(observer)
        handler.removeCallbacks(reloadTask)
    }

    private fun markRead() {
        if (threadId < 0) return
        val ctx = applicationContext
        val thread = threadId
        lifecycleScope.launch(Dispatchers.IO) {
            SmsRepository.markThreadRead(ctx, thread)
            Notifier.cancel(ctx, thread)
        }
    }

    private fun reload() {
        if (threadId < 0) return
        loadJob?.cancel()
        val ctx = applicationContext
        val thread = threadId
        loadJob = lifecycleScope.launch {
            val messages = withContext(Dispatchers.IO) { SmsRepository.messages(ctx, thread) }
            if (address.isEmpty()) address = messages.lastOrNull()?.address.orEmpty()
            val who = address
            val info = withContext(Dispatchers.IO) { Contacts.lookup(ctx, who) }
            contact = info
            name = info.name ?: address
            updateTitle()

            val sims = Sims.active(ctx)
            adapter.simLabels = if (sims.size > 1) sims.associate { it.subId to it.shortLabel(ctx) } else emptyMap()
            adapter.contactName = name

            val atBottom = !binding.list.canScrollVertically(1)
            val newOwn = announceChanges(messages)
            adapter.submit(ctx, messages)
            if (atBottom || newOwn) binding.list.scrollToPosition(adapter.itemCount - 1)
            updateSelectionUi()
            if (isResumedNow && messages.any { it.isIncoming && !it.read }) markRead()
        }
    }

    /** Reads out new messages and changes such as Sent or Failed. Returns true if the person just sent one. */
    private fun announceChanges(messages: List<Message>): Boolean {
        if (!loadedOnce) {
            messages.forEach { knownStates[it.id] = it.state }
            loadedOnce = true
            return false
        }
        var newOwn = false
        for (m in messages) {
            val before = knownStates[m.id]
            val now = m.state
            if (before == null) {
                if (m.isIncoming) {
                    if (isResumedNow) say(getString(R.string.announce_received, name, m.body))
                } else {
                    newOwn = true
                }
            } else if (before != now) {
                when (now) {
                    MessageState.SENT -> say(getString(R.string.status_sent))
                    MessageState.DELIVERED -> say(getString(R.string.status_delivered))
                    MessageState.FAILED -> say(getString(R.string.announce_failed))
                    MessageState.NOT_DELIVERED -> say(getString(R.string.status_not_delivered))
                    else -> Unit
                }
            }
            knownStates[m.id] = now
        }
        return newOwn
    }

    private fun say(text: String) = binding.list.announceForAccessibility(text)

    private fun updateTitle() {
        binding.toolbar.title = if (inSelection) binding.toolbar.title else name
        if (!inSelection) binding.toolbar.subtitle = if (contact.name != null) address else null
        binding.toolbar.menu.findItem(R.id.action_contact)?.setTitle(
            if (contact.lookupUri != null) R.string.open_contact else R.string.add_contact
        )
    }

    private fun send(text: String, subId: Int): Boolean {
        if (address.isBlank()) return false
        if (threadId >= 0) Prefs.setThreadSim(this, threadId, subId)
        val ctx = applicationContext
        val to = address
        lifecycleScope.launch(Dispatchers.IO) { SmsSender.send(ctx, listOf(to), text, subId) }
        return true
    }

    // ---- Toolbar and selection ----

    private fun showNormalToolbar() {
        binding.toolbar.menu.clear()
        binding.toolbar.inflateMenu(R.menu.conversation)
        binding.toolbar.setNavigationIcon(R.drawable.ic_arrow_back)
        binding.toolbar.setNavigationContentDescription(R.string.back)
        binding.toolbar.setNavigationOnClickListener { finish() }
        binding.toolbar.setOnMenuItemClickListener { onMenuItem(it) }
        binding.toolbar.title = name
        updateTitle()
    }

    private fun updateSelectionUi() {
        val count = adapter.selected.size
        if (count == 0) {
            if (inSelection) {
                inSelection = false
                showNormalToolbar()
            }
            backCallback.isEnabled = false
            return
        }
        if (!inSelection) {
            inSelection = true
            binding.toolbar.menu.clear()
            binding.toolbar.inflateMenu(R.menu.conversation_selection)
            binding.toolbar.setNavigationIcon(R.drawable.ic_close)
            binding.toolbar.setNavigationContentDescription(R.string.cancel_selection)
            binding.toolbar.setNavigationOnClickListener { clearSelection() }
            binding.toolbar.subtitle = null
        }
        binding.toolbar.title = resources.getQuantityString(R.plurals.selected_count, count, count)
        backCallback.isEnabled = true
    }

    private fun clearSelection() {
        adapter.selected.clear()
        adapter.refreshSelection()
        updateSelectionUi()
        say(getString(R.string.selection_cleared))
    }

    private fun selectedMessages(): List<Message> = adapter.messages.filter { it.id in adapter.selected }

    private fun onMenuItem(item: MenuItem): Boolean {
        when (item.itemId) {
            R.id.action_call -> startActivity(Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", address, null)))
            R.id.action_contact -> openContact()
            R.id.action_delete_thread -> confirmDeleteThread()
            R.id.action_copy -> copy(selectedMessages())
            R.id.action_forward -> forward(selectedMessages())
            R.id.action_delete -> confirmDelete(selectedMessages())
            R.id.action_select_all -> {
                adapter.selected.addAll(adapter.messages.map { it.id })
                adapter.refreshSelection()
                updateSelectionUi()
                say(binding.toolbar.title.toString())
            }
            else -> return false
        }
        return true
    }

    private fun openContact() {
        val intent = contact.lookupUri?.let { Intent(Intent.ACTION_VIEW, it) }
            ?: Intent(Intent.ACTION_INSERT_OR_EDIT)
                .setType(ContactsContract.Contacts.CONTENT_ITEM_TYPE)
                .putExtra(ContactsContract.Intents.Insert.PHONE, address)
        try {
            startActivity(intent)
        } catch (e: ActivityNotFoundException) {
            Toast.makeText(this, R.string.no_contacts_app, Toast.LENGTH_SHORT).show()
        }
    }

    // ---- Message actions ----

    override fun onMessageClick(message: Message) {
        val options = mutableListOf<Pair<String, () -> Unit>>(
            getString(R.string.copy) to { onCopy(message) },
            getString(R.string.forward) to { onForward(message) },
        )
        if (message.state == MessageState.FAILED) options.add(getString(R.string.try_again) to { onResend(message) })
        options.add(getString(R.string.delete) to { onDelete(message) })
        options.add(getString(R.string.select_more) to { onToggleSelect(message) })
        options.add(getString(R.string.details) to { showDetails(message) })
        MaterialAlertDialogBuilder(this)
            .setTitle(R.string.message_options)
            .setItems(options.map { it.first }.toTypedArray()) { _, which -> options[which].second() }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    override fun onToggleSelect(message: Message) {
        val nowSelected = if (message.id in adapter.selected) {
            adapter.selected.remove(message.id); false
        } else {
            adapter.selected.add(message.id); true
        }
        adapter.refreshSelection()
        updateSelectionUi()
        val count = adapter.selected.size
        say(
            getString(if (nowSelected) R.string.selected else R.string.not_selected) +
                if (count > 0) ". " + resources.getQuantityString(R.plurals.selected_count, count, count) else ""
        )
    }

    override fun onCopy(message: Message) = copy(listOf(message))

    override fun onForward(message: Message) = forward(listOf(message))

    override fun onDelete(message: Message) = confirmDelete(listOf(message))

    override fun onResend(message: Message) {
        val subId = message.subId.takeIf { Sims.find(this, it) != null } ?: composer.subId
        val ctx = applicationContext
        val to = address
        lifecycleScope.launch(Dispatchers.IO) {
            if (DefaultSms.isDefault(ctx)) SmsRepository.deleteMessages(ctx, listOf(message.id))
            SmsSender.send(ctx, listOf(to), message.body, subId)
        }
        say(getString(R.string.status_sending))
    }

    private fun copy(messages: List<Message>) {
        if (messages.isEmpty()) return
        val text = messages.joinToString("\n\n") { it.body }
        getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText(getString(R.string.app_name), text))
        Toast.makeText(this, resources.getQuantityString(R.plurals.copied, messages.size, messages.size), Toast.LENGTH_SHORT).show()
        if (adapter.selected.isNotEmpty()) clearSelection()
    }

    private fun forward(messages: List<Message>) {
        if (messages.isEmpty()) return
        val text = messages.joinToString("\n\n") { it.body }
        startActivity(Intent(this, ComposeActivity::class.java).putExtra(Intent.EXTRA_TEXT, text))
        if (adapter.selected.isNotEmpty()) clearSelection()
    }

    private fun confirmDelete(messages: List<Message>) {
        if (messages.isEmpty()) return
        if (!DefaultSms.isDefault(this)) {
            DefaultSms.explain(this, roleLauncher)
            return
        }
        val n = messages.size
        MaterialAlertDialogBuilder(this)
            .setTitle(resources.getQuantityString(R.plurals.delete_messages_title, n, n))
            .setMessage(R.string.cannot_undo)
            .setPositiveButton(R.string.delete) { _, _ ->
                val ctx = applicationContext
                val ids = messages.map { it.id }
                lifecycleScope.launch {
                    withContext(Dispatchers.IO) { SmsRepository.deleteMessages(ctx, ids) }
                    adapter.selected.clear()
                    updateSelectionUi()
                    say(resources.getQuantityString(R.plurals.deleted_messages, n, n))
                    if (n == adapter.messages.size) finish()
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun confirmDeleteThread() {
        if (!DefaultSms.isDefault(this)) {
            DefaultSms.explain(this, roleLauncher)
            return
        }
        MaterialAlertDialogBuilder(this)
            .setTitle(getString(R.string.delete_thread_title, name))
            .setMessage(R.string.cannot_undo)
            .setPositiveButton(R.string.delete) { _, _ ->
                val ctx = applicationContext
                val thread = threadId
                lifecycleScope.launch {
                    withContext(Dispatchers.IO) { SmsRepository.deleteThreads(ctx, listOf(thread)) }
                    Notifier.cancel(ctx, thread)
                    Toast.makeText(ctx, resources.getQuantityString(R.plurals.deleted_conversations, 1, 1), Toast.LENGTH_SHORT).show()
                    finish()
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun showDetails(m: Message) {
        val info = SegmentCounter.count(m.body)
        val lines = mutableListOf<String>()
        lines.add(getString(if (m.isIncoming) R.string.detail_from else R.string.detail_to, name, address))
        lines.add(getString(if (m.isIncoming) R.string.detail_received else R.string.detail_sent, Format.fullTime(this, m.date)))
        Sims.find(this, m.subId)?.let { lines.add(getString(R.string.detail_sim, it.label(this))) }
        MessageAdapter.statusText(this, m.state)?.let { lines.add(getString(R.string.detail_status, it)) }
        lines.add(resources.getQuantityString(R.plurals.detail_length, info.parts, m.body.length, info.parts))
        MaterialAlertDialogBuilder(this)
            .setTitle(R.string.details)
            .setMessage(lines.joinToString("\n"))
            .setPositiveButton(R.string.ok, null)
            .show()
    }
}
