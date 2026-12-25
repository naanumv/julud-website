package com.naanumv.sms.ui

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.database.ContentObserver
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.ContactsContract
import android.provider.Telephony
import android.graphics.Bitmap
import android.media.MediaPlayer
import android.util.LruCache
import android.view.MenuItem
import android.widget.ImageView
import android.view.View
import android.view.inputmethod.EditorInfo
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.widget.doAfterTextChanged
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
import com.naanumv.sms.mms.MmsMedia
import com.naanumv.sms.mms.MmsPart
import com.naanumv.sms.mms.MmsStore
import com.naanumv.sms.mms.MmsTransport
import com.naanumv.sms.mms.StoredPart
import com.naanumv.sms.notify.Notifier
import com.naanumv.sms.send.SmsSender
import com.naanumv.sms.util.Format
import com.naanumv.sms.util.Prefs
import com.naanumv.sms.util.SegmentCounter
import com.naanumv.sms.util.TextTools
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** One conversation: its messages, search inside it, and the bar to write back. */
class ConversationActivity : BaseActivity(), MessageAdapter.Listener {
    companion object {
        private const val EXTRA_THREAD = "thread_id"
        private const val EXTRA_ADDRESS = "address"
        private const val EXTRA_MESSAGE = "message_id"
        private const val EXTRA_QUERY = "query"

        /** The conversation on screen, so new messages there are read out instead of notified. */
        @Volatile
        var visibleThreadId: Long = -1L

        fun intent(context: Context, threadId: Long, address: String): Intent =
            Intent(context, ConversationActivity::class.java)
                .putExtra(EXTRA_THREAD, threadId)
                .putExtra(EXTRA_ADDRESS, address)

        /** Opens the chat at [messageId], with [query] marked, from the search screen. */
        fun intentAt(context: Context, threadId: Long, address: String, messageId: Long, query: String): Intent =
            intent(context, threadId, address).putExtra(EXTRA_MESSAGE, messageId).putExtra(EXTRA_QUERY, query)
    }

    private lateinit var binding: ActivityConversationBinding
    private lateinit var composer: ComposerController
    private lateinit var caller: Caller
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

    /** Everyone in this conversation; more than one makes it a group chat (MMS). */
    private var recipients: List<String> = emptyList()
    private val isGroup: Boolean get() = recipients.size > 1
    private var player: MediaPlayer? = null
    private var playingPart = -1L
    private val pictures = LruCache<Long, Bitmap>(24)

    private var matchIds: List<Long> = emptyList()
    private var matchIndex = -1
    private var jumpToMessage = -1L

    private val observer = object : ContentObserver(handler) {
        override fun onChange(selfChange: Boolean) {
            handler.removeCallbacks(reloadTask)
            handler.postDelayed(reloadTask, 250)
        }
    }

    private val roleLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { }

    private val backCallback = object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() {
            if (adapter.selected.isNotEmpty()) clearSelection() else closeSearch()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityConversationBinding.inflate(layoutInflater)
        setContentView(binding.root)

        threadId = intent.getLongExtra(EXTRA_THREAD, -1L)
        address = intent.getStringExtra(EXTRA_ADDRESS).orEmpty()
        if (threadId < 0 && address.isNotEmpty()) threadId = SmsRepository.threadIdFor(this, address)
        name = address
        jumpToMessage = intent.getLongExtra(EXTRA_MESSAGE, -1L)

        binding.list.layoutManager = LinearLayoutManager(this).apply { stackFromEnd = true }
        binding.list.adapter = adapter
        caller = Caller(this)
        composer = ComposerController(this, binding.composer, { if (isGroup) recipients else listOfNotNull(address.takeIf { it.isNotBlank() }) }, separate = false) { text, subId, files ->
            send(text, subId, files)
        }
        setUpSearch()
        onBackPressedDispatcher.addCallback(this, backCallback)
        showNormalToolbar()
        updateReplyBar()
        intent.getStringExtra(EXTRA_QUERY)?.takeIf { it.isNotBlank() }?.let { openSearch(it) }
    }

    override fun onStart() {
        super.onStart()
        contentResolver.registerContentObserver(Telephony.Sms.CONTENT_URI, true, observer)
        contentResolver.registerContentObserver(MmsStore.CONTENT_URI, true, observer)
        composer.refresh()
        adapter.textSize = Prefs.textSize(this)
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
        stopPlaying()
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
            val (messages, people) = withContext(Dispatchers.IO) {
                SmsRepository.messages(ctx, thread) to SmsRepository.recipientsOf(ctx, thread)
            }
            if (people.isNotEmpty()) recipients = people
            if (address.isEmpty()) address = recipients.firstOrNull() ?: messages.lastOrNull()?.address.orEmpty()
            if (recipients.isEmpty() && address.isNotEmpty()) recipients = listOf(address)
            composer.peopleChanged()
            val who = address
            val group = recipients
            val (info, groupName) = withContext(Dispatchers.IO) {
                Contacts.lookup(ctx, who) to Contacts.groupName(ctx, group)
            }
            contact = info
            name = if (isGroup) groupName else info.name ?: address
            updateTitle()
            updateReplyBar()

            val sims = Sims.active(ctx)
            adapter.simLabels = if (sims.size > 1) sims.associate { it.subId to it.shortLabel(ctx) } else emptyMap()
            adapter.contactName = name
            adapter.groupChat = isGroup

            val atBottom = !binding.list.canScrollVertically(1)
            val newOwn = announceChanges(messages)
            adapter.submit(ctx, messages)
            if (binding.searchBar.visibility == View.VISIBLE) refreshMatches(keepPosition = true)
            when {
                jumpToMessage >= 0 -> {
                    if (matchIds.isNotEmpty()) focusMatch() else goToMessage(jumpToMessage)
                    jumpToMessage = -1L
                }
                atBottom || newOwn -> binding.list.scrollToPosition(adapter.itemCount - 1)
            }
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
                    if (isResumedNow) {
                        val from = if (isGroup) Contacts.displayName(this, m.address) else name
                        val what = (m.parts.map { MessageAdapter.partLabel(this, it) } + m.body).filter { it.isNotEmpty() }
                        say(getString(R.string.announce_received, from, what.joinToString(". ")))
                    }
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

    private fun goToMessage(id: Long) {
        val pos = adapter.positionOf(id)
        if (pos >= 0) (binding.list.layoutManager as LinearLayoutManager).scrollToPositionWithOffset(pos, binding.list.height / 3)
    }

    private fun updateTitle() {
        if (!inSelection) {
            binding.toolbar.title = name
            binding.toolbar.subtitle = when {
                isGroup -> resources.getQuantityString(R.plurals.people_count, recipients.size, recipients.size)
                contact.name != null -> address
                else -> null
            }
        }
        title = name
        val menu = binding.toolbar.menu
        menu.findItem(R.id.action_contact)?.setTitle(
            if (contact.lookupUri != null) R.string.open_contact else R.string.add_contact
        )
        menu.findItem(R.id.action_call)?.isVisible = !isGroup && !TextTools.isNamedSender(address)
        menu.findItem(R.id.action_contact)?.isVisible = !isGroup
    }

    /** Senders such as banks use a name, not a number, and can't receive replies. */
    private fun updateReplyBar() {
        val named = !isGroup && TextTools.isNamedSender(address)
        binding.composer.root.visibility = if (named) View.GONE else View.VISIBLE
        binding.noReply.visibility = if (named || isGroup) View.VISIBLE else View.GONE
        binding.noReply.text = when {
            named -> getString(R.string.no_reply_to_name, address)
            isGroup -> getString(R.string.group_chat_note)
            else -> ""
        }
    }

    /**
     * Text alone goes as SMS (joined SMS when long). Pictures, voice and files go as MMS,
     * and so does anything in a group chat, so everyone stays in one conversation.
     */
    private fun send(text: String, subId: Int, files: List<MmsPart>): Boolean {
        if (address.isBlank()) return false
        val ctx = applicationContext
        val to = if (isGroup) recipients else listOf(address)
        lifecycleScope.launch(Dispatchers.IO) {
            if (files.isNotEmpty() || to.size > 1) MmsTransport.send(ctx, to, text, files, subId)
            else SmsSender.send(ctx, to, text, subId)
        }
        return true
    }

    // ---- Pictures, videos, files and voice messages ----

    override fun loadPicture(part: StoredPart, view: ImageView) {
        view.contentDescription = getString(R.string.attachment_picture)
        pictures.get(part.id)?.let {
            view.setImageBitmap(it)
            return
        }
        view.setImageDrawable(null)
        view.tag = part.id
        val ctx = applicationContext
        val maxPx = (220 * resources.displayMetrics.density).toInt()
        lifecycleScope.launch {
            val bitmap = withContext(Dispatchers.IO) { MmsMedia.thumbnail(ctx, part, maxPx) } ?: return@launch
            pictures.put(part.id, bitmap)
            if (view.tag == part.id) view.setImageBitmap(bitmap)
        }
    }

    override fun onOpenPart(message: Message, part: StoredPart) {
        if (!part.isAudio) {
            MmsMedia.open(this, part)
            return
        }
        if (playingPart == part.id) {
            stopPlaying()
            say(getString(R.string.voice_stopped))
            return
        }
        stopPlaying()
        try {
            player = MediaPlayer().apply {
                setDataSource(this@ConversationActivity, part.uri)
                setOnCompletionListener {
                    stopPlaying()
                    say(getString(R.string.voice_finished))
                }
                prepare()
                start()
            }
            playingPart = part.id
            say(getString(R.string.voice_playing))
        } catch (e: Exception) {
            stopPlaying()
            Toast.makeText(this, R.string.attach_unreadable, Toast.LENGTH_SHORT).show()
        }
    }

    private fun stopPlaying() {
        player?.release()
        player = null
        playingPart = -1L
    }

    // ---- Search in this chat ----

    private fun setUpSearch() {
        binding.searchInput.doAfterTextChanged { refreshMatches(keepPosition = false) }
        binding.searchInput.setOnEditorActionListener { _, actionId, _ ->
            if (actionId == EditorInfo.IME_ACTION_SEARCH) {
                moveMatch(-1)
                true
            } else false
        }
        binding.matchPrevious.setOnClickListener { moveMatch(-1) }
        binding.matchNext.setOnClickListener { moveMatch(1) }
        binding.searchClose.setOnClickListener { closeSearch() }
    }

    private fun openSearch(query: String = "") {
        binding.searchBar.visibility = View.VISIBLE
        if (query.isNotEmpty()) binding.searchInput.setText(query)
        binding.searchInput.requestFocus()
        backCallback.isEnabled = true
    }

    private fun closeSearch() {
        binding.searchBar.visibility = View.GONE
        binding.searchInput.setText("")
        adapter.highlight = ""
        adapter.currentMatchId = -1L
        adapter.refreshSelection()
        backCallback.isEnabled = adapter.selected.isNotEmpty()
        say(getString(R.string.search_closed))
    }

    /** Finds the messages holding the searched words; newest match first unless [keepPosition]. */
    private fun refreshMatches(keepPosition: Boolean) {
        val query = binding.searchInput.text?.toString()?.trim().orEmpty()
        if (!loadedOnce) {
            // The messages aren't loaded yet; reload() finds the matches once they are.
            adapter.highlight = query
            return
        }
        val previous = matchIds.getOrNull(matchIndex)
        matchIds = if (query.isEmpty()) emptyList()
        else adapter.messages.filter { it.body.contains(query, ignoreCase = true) }.map { it.id }
        matchIndex = when {
            matchIds.isEmpty() -> -1
            keepPosition && previous != null && previous in matchIds -> matchIds.indexOf(previous)
            jumpToMessage in matchIds -> matchIds.indexOf(jumpToMessage)
            else -> matchIds.lastIndex
        }
        adapter.highlight = query
        adapter.currentMatchId = matchIds.getOrNull(matchIndex) ?: -1L
        adapter.refreshSelection()
        updateMatchCount()
        if (!keepPosition && query.isNotEmpty()) {
            if (matchIds.isEmpty()) say(getString(R.string.no_matches)) else focusMatch()
        }
    }

    private fun moveMatch(step: Int) {
        if (matchIds.isEmpty()) {
            say(getString(R.string.no_matches))
            return
        }
        matchIndex = (matchIndex + step + matchIds.size) % matchIds.size
        adapter.currentMatchId = matchIds[matchIndex]
        adapter.refreshSelection()
        updateMatchCount()
        focusMatch()
    }

    private fun updateMatchCount() {
        binding.matchCount.text =
            if (matchIds.isEmpty()) "" else getString(R.string.match_count, matchIndex + 1, matchIds.size)
    }

    private fun focusMatch() {
        val id = matchIds.getOrNull(matchIndex) ?: return
        goToMessage(id)
        val m = adapter.messages.firstOrNull { it.id == id } ?: return
        val who = if (m.isIncoming) name else getString(R.string.you)
        say(getString(R.string.match_spoken, matchIndex + 1, matchIds.size, who, m.body, Format.shortTime(this, m.date)))
    }

    // ---- Toolbar and selection ----

    private fun showNormalToolbar() {
        binding.toolbar.menu.clear()
        binding.toolbar.inflateMenu(R.menu.conversation)
        binding.toolbar.setNavigationIcon(R.drawable.ic_arrow_back)
        binding.toolbar.setNavigationContentDescription(R.string.back)
        binding.toolbar.setNavigationOnClickListener { finish() }
        binding.toolbar.setOnMenuItemClickListener { onMenuItem(it) }
        // Tapping the name opens the profile, as in other messaging apps.
        binding.toolbar.setOnClickListener { openInfo() }
        A11y.setClickLabel(binding.toolbar, getString(R.string.open_profile))
        updateTitle()
    }

    private fun updateSelectionUi() {
        val count = adapter.selected.size
        if (count == 0) {
            if (inSelection) {
                inSelection = false
                showNormalToolbar()
            }
            backCallback.isEnabled = binding.searchBar.visibility == View.VISIBLE
            return
        }
        if (!inSelection) {
            inSelection = true
            binding.toolbar.menu.clear()
            binding.toolbar.inflateMenu(R.menu.conversation_selection)
            binding.toolbar.setNavigationIcon(R.drawable.ic_close)
            binding.toolbar.setNavigationContentDescription(R.string.cancel_selection)
            binding.toolbar.setNavigationOnClickListener { clearSelection() }
            binding.toolbar.setOnClickListener(null)
            binding.toolbar.isClickable = false
            androidx.core.view.ViewCompat.removeAccessibilityAction(
                binding.toolbar, androidx.core.view.accessibility.AccessibilityNodeInfoCompat.ACTION_CLICK
            )
            binding.toolbar.subtitle = null
        }
        binding.toolbar.title = resources.getQuantityString(R.plurals.selected_count, count, count)
        binding.toolbar.menu.findItem(R.id.action_select_all)?.setTitle(
            if (count == adapter.messages.size) R.string.unselect_all else R.string.select_all
        )
        backCallback.isEnabled = true
    }

    private fun clearSelection() {
        adapter.selected.clear()
        adapter.refreshSelection()
        updateSelectionUi()
        say(getString(R.string.selection_cleared))
    }

    private fun selectedMessages(): List<Message> = adapter.messages.filter { it.id in adapter.selected }

    private fun joined(messages: List<Message>) = messages.joinToString("\n\n") { it.body }

    private fun onMenuItem(item: MenuItem): Boolean {
        when (item.itemId) {
            R.id.action_call -> caller.call(address)
            R.id.action_info -> openInfo()
            R.id.action_search_chat -> openSearch()
            R.id.action_contact -> openContact()
            R.id.action_delete_thread -> confirmDeleteThread()
            R.id.action_copy -> copy(selectedMessages())
            R.id.action_share -> selectedMessages().takeIf { it.isNotEmpty() }?.let {
                MessageActions.share(this, joined(it))
                clearSelection()
            }
            R.id.action_forward -> selectedMessages().takeIf { it.isNotEmpty() }?.let {
                MessageActions.forward(this, joined(it))
                clearSelection()
            }
            R.id.action_delete -> confirmDelete(selectedMessages())
            R.id.action_select_all -> {
                val all = adapter.messages.map { it.id }
                if (adapter.selected.containsAll(all)) {
                    clearSelection()
                } else {
                    adapter.selected.addAll(all)
                    adapter.refreshSelection()
                    updateSelectionUi()
                    say(binding.toolbar.title.toString())
                }
            }
            else -> return false
        }
        return true
    }

    /** The chat's profile: Call, notification sound and saved SIM. */
    private fun openInfo() {
        if (recipients.isNotEmpty()) startActivity(ChatInfoActivity.intent(this, recipients))
    }

    private fun openContact() {
        val intent = contact.lookupUri?.let { Intent(Intent.ACTION_VIEW, it) }
            ?: Intent(Intent.ACTION_INSERT_OR_EDIT)
                .setType(ContactsContract.Contacts.CONTENT_ITEM_TYPE)
                .putExtra(ContactsContract.Intents.Insert.PHONE, address)
        try {
            startActivity(intent)
        } catch (e: ActivityNotFoundException) {
            Toast.makeText(this, R.string.no_app_for_this, Toast.LENGTH_SHORT).show()
        }
    }

    // ---- Message actions ----

    override fun actionsFor(message: Message): List<Pair<String, () -> Unit>> {
        val list = mutableListOf<Pair<String, () -> Unit>>()
        message.parts.forEach { part ->
            val label = if (part.isAudio) getString(R.string.play_voice)
            else getString(R.string.open_part, MessageAdapter.partLabel(this, part), part.name)
            list.add(label to { onOpenPart(message, part) })
        }
        if (isGroup || !TextTools.isNamedSender(address)) list.add(getString(R.string.reply) to { composer.quote(message.body) })
        list.add(getString(R.string.copy_text) to { copy(listOf(message)) })
        TextTools.oneTimeCode(message.body)?.let { code ->
            list.add(getString(R.string.copy_code, code) to {
                MessageActions.copyCode(this, code)
            })
        }
        list.add(getString(R.string.share) to { MessageActions.share(this, message.body) })
        list.add(getString(R.string.forward) to { MessageActions.forward(this, message.body) })
        TextTools.links(message.body).forEach { link ->
            list.add(getString(R.string.open_link, link) to { MessageActions.openLink(this, link) })
            list.add(getString(R.string.copy_link, link) to { MessageActions.copy(this, link, getString(R.string.link_copied)) })
        }
        TextTools.phoneNumbers(message.body).forEach { number ->
            list.add(getString(R.string.call_number, number) to { MessageActions.dial(this, number) })
        }
        if (message.state == MessageState.FAILED) list.add(getString(R.string.try_again) to { resend(message) })
        list.add(getString(R.string.delete) to { confirmDelete(listOf(message)) })
        return list
    }

    override fun onCopyCode(code: String) = MessageActions.copyCode(this, code)

    override fun onOpenLink(link: String) = MessageActions.openLink(this, link)

    override fun onMessageClick(message: Message) {
        val options = actionsFor(message).toMutableList()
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

    private fun resend(message: Message) {
        val subId = message.subId.takeIf { Sims.find(this, it) != null } ?: composer.subId
        val ctx = applicationContext
        val to = address
        val people = if (isGroup) recipients else listOf(to)
        lifecycleScope.launch(Dispatchers.IO) {
            // An MMS goes again with its pictures and files, read back from the store.
            val files = message.parts.mapNotNull { p ->
                try {
                    ctx.contentResolver.openInputStream(p.uri)?.use { MmsPart(p.contentType, p.name, it.readBytes()) }
                } catch (e: Exception) {
                    null
                }
            }
            if (DefaultSms.isDefault(ctx)) SmsRepository.deleteMessages(ctx, listOf(message.id))
            if (message.isMms) MmsTransport.send(ctx, people, message.body, files, subId)
            else SmsSender.send(ctx, people, message.body, subId)
        }
        say(getString(R.string.status_sending))
    }

    private fun copy(messages: List<Message>) {
        if (messages.isEmpty()) return
        MessageActions.copy(this, joined(messages), resources.getQuantityString(R.plurals.copied, messages.size, messages.size))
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
                val all = n == adapter.messages.size
                lifecycleScope.launch {
                    withContext(Dispatchers.IO) { SmsRepository.deleteMessages(ctx, ids) }
                    adapter.selected.clear()
                    updateSelectionUi()
                    say(resources.getQuantityString(R.plurals.deleted_messages, n, n))
                    if (all) finish()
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
