package com.naanumv.sms.ui

import com.naanumv.sms.data.Archive
import com.naanumv.sms.util.Format
import com.naanumv.sms.send.ScheduledSender
import com.naanumv.sms.data.Scheduled
import com.naanumv.sms.data.Drafts
import android.content.Context
import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.database.ContentObserver
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Telephony
import android.view.MenuItem
import android.view.View
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import android.view.animation.AnimationUtils
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.naanumv.sms.R
import com.naanumv.sms.data.Contacts
import com.naanumv.sms.data.SmsRepository
import com.naanumv.sms.data.Spam
import com.naanumv.sms.databinding.ActivityMainBinding
import com.naanumv.sms.mms.MmsStore
import com.naanumv.sms.notify.Notifier
import com.naanumv.sms.util.Prefs
import com.naanumv.sms.util.Recipients
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** The list of conversations. */
class MainActivity : BaseActivity(), ConversationAdapter.Listener {
    private lateinit var binding: ActivityMainBinding
    private val adapter = ConversationAdapter(this)
    private var setupAfterWelcome = false
    private val caller = Caller(this)
    private val handler = Handler(Looper.getMainLooper())
    private val reloadTask = Runnable { reload() }
    private var loadJob: Job? = null
    private var inSelection = false

    /** Every conversation; the list shows those that pass the chosen filter. */
    private var allRows: List<ConversationRow> = emptyList()

    /** True once the list has been read from the phone's messages (not just the saved copy). */
    private var freshLoaded = false

    /** True while the archived chats are shown instead of the main list. */
    private var showingArchive = false
    /** The chosen filter, from the Filter chats drop-down. */
    private enum class Filter(val label: Int) {
        ALL(R.string.filter_all),
        UNREAD(R.string.filter_unread),
        GROUPS(R.string.filter_groups),
        BUSINESS(R.string.filter_business),
        UNKNOWN(R.string.filter_unknown),
        SPAM(R.string.filter_spam),
    }

    private var filter = Filter.ALL

    /** The filters shown in the drop-down right now (Spam only when something is in it). */
    private var shownFilters: List<Filter> = Filter.entries.filter { it != Filter.SPAM }

    private val observer = object : ContentObserver(handler) {
        override fun onChange(selfChange: Boolean) {
            handler.removeCallbacks(reloadTask)
            handler.postDelayed(reloadTask, 300)
        }
    }

    private val permissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { reload() }

    private val roleLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        updateDefaultCard()
        val granted = DefaultSms.granted(this, result.resultCode)
        // Refused, and the app came from a downloaded file on Android 13+: show the way through once per
        // try. Never decided from a setting the app cannot read, so it can't send the person round in a loop.
        if (!granted && DefaultSms.mayBeRestricted(this) && !restrictedHelpShown) {
            restrictedHelpShown = true
            showRestrictedHelp()
        } else {
            restrictedHelpShown = false
            askPermissions()
        }
        reload()
    }

    /** The guide was shown for this try; the next refusal after coming back is a choice, not a block. */
    private var restrictedHelpShown = false

    companion object {
        /** Looked for an update since the app process started: once per opening, not on every return to the list. */
        private var updateChecked = false
    }

    /** Set while the person is on App info allowing restricted settings; checked when they come back. */
    private var awaitingRestricted = false

    /** Short steps, read in order by TalkBack, with a button that opens MV SMS's App info page. */
    private fun showRestrictedHelp() {
        MaterialAlertDialogBuilder(this)
            .setTitle(R.string.restricted_title)
            .setMessage(R.string.restricted_steps)
            .setPositiveButton(R.string.restricted_open) { _, _ ->
                awaitingRestricted = true
                try {
                    DefaultSms.openAppInfo(this)
                } catch (e: android.content.ActivityNotFoundException) {
                    awaitingRestricted = false
                    android.widget.Toast.makeText(this, R.string.no_app_for_this, android.widget.Toast.LENGTH_LONG).show()
                }
            }
            .setNegativeButton(R.string.restricted_later, null)
            .show()
    }

    private val backCallback = object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() = if (adapter.selected.isNotEmpty()) clearSelection() else showArchive(false)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        binding.toolbar.setOnMenuItemClickListener { onMenuItem(it) }
        binding.list.layoutManager = LinearLayoutManager(this)
        binding.list.adapter = adapter
        showSavedList()
        // Rows fade in on first show, unless the phone's "Remove animations" setting is on.
        if (android.animation.ValueAnimator.areAnimatorsEnabled()) {
            binding.list.layoutAnimation = android.view.animation.AnimationUtils.loadLayoutAnimation(this, R.anim.list_in)
        }
        if (animationsOn) binding.list.layoutAnimation = AnimationUtils.loadLayoutAnimation(this, R.anim.list_fade_in)
        binding.fabNew.setOnClickListener { startActivity(Intent(this, ComposeActivity::class.java)) }
        binding.defaultButton.setOnClickListener { restrictedHelpShown = false; roleLauncher.launch(DefaultSms.requestIntent(this)) }
        binding.archivedButton.setOnClickListener { showArchive(true) }
        A11y.setClickLabel(binding.archivedButton, getString(R.string.archived_open))
        binding.filterInput.setOnItemClickListener { _, _, position, _ ->
            filter = shownFilters.getOrElse(position) { Filter.ALL }
            adapter.selected.clear()
            showRows()
            binding.list.announceForAccessibility(
                resources.getQuantityString(R.plurals.showing_chats, adapter.itemCount, adapter.itemCount)
            )
        }
        A11y.setClickLabel(binding.filterInput, getString(R.string.filter_hint))
        onBackPressedDispatcher.addCallback(this, backCallback)
        showNormalToolbar()

        // A new person sees the welcome screen first; the default-app question follows when they come back.
        if (Prefs.welcomeSeen(this)) firstSetup()
        else {
            setupAfterWelcome = true
            startActivity(Intent(this, WelcomeActivity::class.java))
        }
    }

    override fun onStart() {
        super.onStart()
        checkUpdateOnOpen()
        // Brings the app icon's number in line with every unread message, old ones included.
        com.naanumv.sms.notify.BadgeSync.refreshAsync(this)
        contentResolver.registerContentObserver(Telephony.Sms.CONTENT_URI, true, observer)
        contentResolver.registerContentObserver(MmsStore.CONTENT_URI, true, observer)
        Contacts.clear()
        updateDefaultCard()
        reload()
    }

    override fun onStop() {
        super.onStop()
        contentResolver.unregisterContentObserver(observer)
        handler.removeCallbacks(reloadTask)
    }

    private fun askPermissions() {
        val wanted = mutableListOf(
            Manifest.permission.READ_SMS,
            Manifest.permission.SEND_SMS,
            Manifest.permission.RECEIVE_SMS,
            Manifest.permission.READ_CONTACTS,
            Manifest.permission.READ_PHONE_STATE,
        )
        if (Build.VERSION.SDK_INT >= 33) wanted.add(Manifest.permission.POST_NOTIFICATIONS)
        val missing = wanted.filter {
            ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isNotEmpty()) permissionLauncher.launch(missing.toTypedArray())
    }

    private fun firstSetup() {
        if (!DefaultSms.isDefault(this) && Prefs.firstDefaultAsk(this)) {
            roleLauncher.launch(DefaultSms.requestIntent(this))
        } else {
            askPermissions()
        }
    }

    /**
     * Looks for a newer version once each time the app is opened, as NGO Manager does (owner, 2026-12-27), so an update
     * reaches people the day it is published, not only with the daily check. Quiet when offline or nothing is new;
     * follows the Settings > Updates switch.
     */
    private fun checkUpdateOnOpen() {
        if (updateChecked || !com.naanumv.sms.util.Prefs.autoUpdateCheck(this)) return
        updateChecked = true
        lifecycleScope.launch {
            val release = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                runCatching { com.naanumv.sms.update.Updates.newer(this@MainActivity) }.getOrNull()
            } ?: return@launch
            if (isFinishing || isDestroyed) return@launch
            MaterialAlertDialogBuilder(this@MainActivity)
                .setTitle(R.string.update_available_title)
                .setMessage(getString(R.string.update_open_text, release.versionName))
                .setPositiveButton(R.string.update_open_see) { _, _ -> startActivity(android.content.Intent(this@MainActivity, UpdateActivity::class.java)) }
                .setNegativeButton(R.string.update_open_later, null)
                .show()
        }
    }

    override fun onResume() {
        super.onResume()
        // Back from App info: once restricted settings are allowed, carry on asking to be the SMS app.
        if (awaitingRestricted) {
            awaitingRestricted = false
            // Straight to Android's own question: whether it is allowed now, Android knows, the app does not.
            if (!DefaultSms.isDefault(this)) roleLauncher.launch(DefaultSms.requestIntent(this))
        }
        if (setupAfterWelcome && Prefs.welcomeSeen(this)) {
            setupAfterWelcome = false
            firstSetup()
        }
    }

    private fun updateDefaultCard() {
        binding.defaultCard.visibility = if (DefaultSms.isDefault(this)) View.GONE else View.VISIBLE
    }

    private fun reload() {
        loadJob?.cancel()
        val ctx = applicationContext
        loadJob = lifecycleScope.launch {
            val rows = withContext(Dispatchers.IO) {
                val pinned = Prefs.pinned(ctx)
                val spam = Spam.keys(ctx)
                SmsRepository.conversations(ctx).map {
                    val contact = Contacts.lookup(ctx, it.address)
                    ConversationRow(
                        it, Contacts.groupName(ctx, it.addresses), contact.photoUri,
                        it.threadId in pinned, known = contact.name != null,
                        spam = Recipients.groupKey(it.addresses.ifEmpty { listOf(it.address) }) in spam,
                    )
                }.sortedByDescending { it.pinned }.let { withExtras(ctx, it) }
            }
            freshLoaded = true
            allRows = rows
            showRows()
            withContext(Dispatchers.IO) { ChatListCache.save(ctx, rows) }
        }
    }

    /** Adds each chat's draft and scheduled messages, which live in the app, not the phone's messages. */
    private fun withExtras(ctx: Context, rows: List<ConversationRow>): List<ConversationRow> {
        val drafts = Drafts.all(ctx)
        val scheduled = Scheduled.all(ctx).groupBy { it.threadId }
        val archived = Archive.archived(ctx, rows.associate { it.conversation.threadId to it.conversation.date })
        return rows.map { r ->
            val id = r.conversation.threadId
            val waiting = scheduled[id].orEmpty()
            r.copy(draft = drafts[id], scheduled = waiting.firstOrNull(), scheduledCount = waiting.size, archived = id in archived)
        }
    }

    override fun onSendScheduledNow(row: ConversationRow) {
        val item = row.scheduled ?: return
        val ctx = applicationContext
        lifecycleScope.launch {
            withContext(Dispatchers.IO) {
                Scheduled.remove(ctx, listOf(item.id))
                ScheduledSender.send(ctx, item)
                ScheduledSender.reschedule(ctx)
            }
            binding.list.announceForAccessibility(getString(R.string.status_sending))
            reload()
        }
    }

    override fun onCancelScheduled(row: ConversationRow) {
        val item = row.scheduled ?: return
        val ctx = applicationContext
        MaterialAlertDialogBuilder(this)
            .setTitle(getString(R.string.scheduled_cancel_title, row.name))
            .setMessage(getString(R.string.scheduled_item, Format.scheduleTime(this, item.at), item.body))
            .setPositiveButton(R.string.scheduled_cancel) { _, _ ->
                lifecycleScope.launch {
                    withContext(Dispatchers.IO) {
                        Scheduled.remove(ctx, listOf(item.id))
                        ScheduledSender.reschedule(ctx)
                    }
                    binding.list.announceForAccessibility(getString(R.string.scheduled_cancelled))
                    reload()
                }
            }
            .setNegativeButton(R.string.scheduled_keep, null)
            .show()
    }

    /** Shows the saved chat list at once on opening, unless the fresh one is already here. */
    private fun showSavedList() {
        val ctx = applicationContext
        lifecycleScope.launch {
            val saved = withContext(Dispatchers.IO) { ChatListCache.load(ctx)?.let { withExtras(ctx, it) } } ?: return@launch
            if (freshLoaded || saved.isEmpty()) return@launch
            allRows = saved
            showRows()
        }
    }

    /** Archived chats show only in Archived; spam chats only in the Spam filter. */
    private fun passes(row: ConversationRow): Boolean = if (showingArchive) row.archived && !row.spam
    else if (filter == Filter.SPAM) row.spam else !row.spam && !row.archived && when (filter) {
        Filter.UNREAD -> row.conversation.unread > 0
        Filter.GROUPS -> row.isGroup
        Filter.BUSINESS -> row.isBusiness
        Filter.UNKNOWN -> row.isUnknown
        else -> true
    }

    /** Shows the conversations that pass the filter, and how many each filter holds. */
    private fun showRows() {
        val spamCount = allRows.count { it.spam }
        if (spamCount == 0 && filter == Filter.SPAM) filter = Filter.ALL
        val archivedCount = allRows.count { it.archived && !it.spam }
        if (archivedCount == 0 && showingArchive) showArchive(false)
        val rows = allRows.filter { passes(it) }
        val normal = allRows.filter { !it.spam && !it.archived }
        binding.archivedButton.visibility = if (archivedCount > 0 && !showingArchive) View.VISIBLE else View.GONE
        binding.archivedButton.text = resources.getQuantityString(R.plurals.archived_chats, archivedCount, archivedCount)
        adapter.submit(rows)
        // Each choice says how many chats it holds: "Unread (5)".
        val counts = mapOf(
            Filter.ALL to normal.size,
            Filter.UNREAD to normal.count { it.conversation.unread > 0 },
            Filter.GROUPS to normal.count { it.isGroup },
            Filter.BUSINESS to normal.count { it.isBusiness },
            Filter.UNKNOWN to normal.count { it.isUnknown },
            Filter.SPAM to spamCount,
        )
        shownFilters = Filter.entries.filter { it != Filter.SPAM || spamCount > 0 }
        val labels = shownFilters.map { f ->
            val n = counts[f] ?: 0
            if (n > 0) getString(R.string.filter_count, getString(f.label), n) else getString(f.label)
        }
        binding.filterInput.setSimpleItems(labels.toTypedArray())
        binding.filterInput.setText(labels[shownFilters.indexOf(filter).coerceAtLeast(0)], false)
        val canRead = ContextCompat.checkSelfPermission(this, Manifest.permission.READ_SMS) ==
            PackageManager.PERMISSION_GRANTED
        binding.emptyView.setText(
            when {
                !canRead -> R.string.no_permission
                filter == Filter.ALL -> R.string.no_messages
                else -> R.string.no_chats_in_filter
            }
        )
        binding.emptyView.visibility = if (rows.isEmpty()) View.VISIBLE else View.GONE
        updateSelectionUi()
    }

    // ---- Toolbar and selection ----

    private fun showNormalToolbar() {
        binding.selectionBar.visibility = android.view.View.GONE
        binding.toolbar.menu.clear()
        binding.toolbar.inflateMenu(R.menu.main)
        if (showingArchive) {
            binding.toolbar.title = getString(R.string.archived_title)
            binding.toolbar.setNavigationIcon(R.drawable.ic_arrow_back)
            binding.toolbar.setNavigationContentDescription(R.string.back_to_chats)
            binding.toolbar.setNavigationOnClickListener { showArchive(false) }
        } else {
            binding.toolbar.title = getString(R.string.app_name)
            binding.toolbar.navigationIcon = null
        }
        binding.fabNew.show()
    }

    /** Opens or leaves the archived chats; the filter drop-down belongs to the main list only. */
    private fun showArchive(show: Boolean) {
        if (showingArchive == show) return
        showingArchive = show
        adapter.selected.clear()
        binding.filterBox.visibility = if (show) View.GONE else View.VISIBLE
        showNormalToolbar()
        showRows()
        backCallback.isEnabled = show
        binding.list.announceForAccessibility(
            if (show) getString(R.string.archived_opened, adapter.itemCount) else getString(R.string.archived_closed)
        )
    }

    /** Archives or unarchives chats; nothing is deleted. */
    private fun archive(rows: List<ConversationRow>, archive: Boolean) {
        if (rows.isEmpty()) return
        Archive.set(this, rows.associate { it.conversation.threadId to it.conversation.date }, archive)
        val n = rows.size
        binding.list.announceForAccessibility(
            resources.getQuantityString(if (archive) R.plurals.archived_done else R.plurals.unarchived_done, n, n)
        )
        if (adapter.selected.isNotEmpty()) {
            adapter.selected.clear()
            updateSelectionUi()
        }
        reload()
    }

    override fun onArchive(row: ConversationRow) = archive(listOf(row), !row.archived)

    private fun updateSelectionUi() {
        val count = adapter.selected.size
        if (count == 0) {
            if (inSelection) {
                inSelection = false
                showNormalToolbar()
            }
            backCallback.isEnabled = showingArchive
            return
        }
        if (!inSelection) {
            inSelection = true
            binding.toolbar.menu.clear()
            binding.toolbar.inflateMenu(R.menu.main_selection)
            binding.toolbar.setNavigationIcon(R.drawable.ic_close)
            binding.toolbar.setNavigationContentDescription(R.string.cancel_selection)
            binding.toolbar.setNavigationOnClickListener { clearSelection() }
            binding.fabNew.hide()
        }
        binding.toolbar.title = resources.getQuantityString(R.plurals.selected_count, count, count)
        binding.toolbar.menu.findItem(R.id.action_select_all)?.setTitle(
            if (count == adapter.items.size) R.string.unselect_all else R.string.select_all
        )
        showSelectionBar()
        backCallback.isEnabled = true
    }

    /**
     * The row at the bottom while chats are chosen: each action with its sign and a short word, all at once (a user's
     * feedback, 2026-12-31: only "Mark as read" showed; pin, archive and delete were hidden under More). Each says what
     * fits the chosen chats: Read or Unread, Pin or Unpin, Archive or Unarchive, Spam or Not spam. Screen readers hear
     * the full action ("Mark as read"), in the row's order after the list.
     */
    private fun showSelectionBar() {
        val chosen = adapter.items.filter { it.conversation.threadId in adapter.selected }
        val anyUnread = chosen.any { it.conversation.unread > 0 }
        val anyUnpinned = chosen.any { !it.pinned }
        val actions = listOf(
            Triple(if (anyUnread) R.string.bar_read else R.string.bar_unread, if (anyUnread) R.string.mark_read else R.string.mark_unread,
                R.drawable.ic_done_all) to { if (anyUnread) markRead(adapter.selected.toList()) else markUnread(adapter.selected.toList()) },
            Triple(if (anyUnpinned) R.string.bar_pin else R.string.bar_unpin, if (anyUnpinned) R.string.pin else R.string.unpin,
                R.drawable.ic_pin) to { pinSelected() },
            Triple(if (showingArchive) R.string.bar_unarchive else R.string.bar_archive, if (showingArchive) R.string.unarchive else R.string.archive,
                R.drawable.ic_archive) to { archive(chosen, !showingArchive) },
            Triple(if (filter == Filter.SPAM) R.string.bar_not_spam else R.string.bar_spam, if (filter == Filter.SPAM) R.string.not_spam else R.string.move_to_spam,
                R.drawable.ic_block) to { if (filter == Filter.SPAM) notSpam(chosen) else confirmSpam(chosen) },
            Triple(R.string.bar_delete, R.string.delete, R.drawable.ic_delete) to { confirmDelete(adapter.selected.toList()) })
        val bar = binding.selectionBar
        bar.removeAllViews()
        actions.forEach { (look, act) ->
            val (word, said, icon) = look
            bar.addView(com.google.android.material.button.MaterialButton(this, null, com.google.android.material.R.attr.borderlessButtonStyle).apply {
                text = getString(word)
                contentDescription = getString(said)
                setIconResource(icon)
                iconGravity = com.google.android.material.button.MaterialButton.ICON_GRAVITY_TOP
                iconPadding = 0
                minHeight = (56 * resources.displayMetrics.density).toInt()
                setPadding(0, paddingTop, 0, paddingBottom)
                maxLines = 1
                ellipsize = android.text.TextUtils.TruncateAt.END
                setOnClickListener { act() }
            }, android.widget.LinearLayout.LayoutParams(0, android.view.ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        }
        bar.visibility = android.view.View.VISIBLE
        // The list's last rows stay above the row.
        binding.list.setPadding(binding.list.paddingLeft, binding.list.paddingTop, binding.list.paddingRight, (96 * resources.displayMetrics.density).toInt())
    }

    private fun clearSelection() {
        adapter.selected.clear()
        adapter.refreshSelection()
        updateSelectionUi()
        binding.list.announceForAccessibility(getString(R.string.selection_cleared))
    }

    private fun onMenuItem(item: MenuItem): Boolean {
        when (item.itemId) {
            R.id.action_search -> startActivity(Intent(this, SearchActivity::class.java))
            R.id.action_groups -> startActivity(Intent(this, GroupsActivity::class.java))
            R.id.action_settings -> startActivity(Intent(this, SettingsActivity::class.java))
            R.id.action_about -> startActivity(Intent(this, AboutActivity::class.java))
            R.id.action_mark_all_read -> markRead(null)
            R.id.action_select_all -> {
                val all = adapter.items.map { it.conversation.threadId }
                if (adapter.selected.containsAll(all)) {
                    clearSelection()
                } else {
                    adapter.selected.addAll(all)
                    adapter.refreshSelection()
                    updateSelectionUi()
                    binding.list.announceForAccessibility(binding.toolbar.title)
                }
            }
            R.id.action_select_unread -> selectUnread()
            else -> return false
        }
        return true
    }

    /** Selects every unread chat in the list, ready to mark read, delete or pin. */
    private fun selectUnread() {
        val unread = adapter.items.filter { it.conversation.unread > 0 }.map { it.conversation.threadId }
        if (unread.isEmpty()) {
            binding.list.announceForAccessibility(getString(R.string.no_unread_chats))
            android.widget.Toast.makeText(this, R.string.no_unread_chats, android.widget.Toast.LENGTH_SHORT).show()
            return
        }
        adapter.selected.clear()
        adapter.selected.addAll(unread)
        adapter.refreshSelection()
        updateSelectionUi()
        binding.list.announceForAccessibility(binding.toolbar.title)
    }

    private fun markUnread(threadIds: List<Long>) {
        if (!DefaultSms.isDefault(this)) {
            DefaultSms.explain(this, roleLauncher)
            return
        }
        val ctx = applicationContext
        lifecycleScope.launch {
            withContext(Dispatchers.IO) { threadIds.forEach { SmsRepository.markThreadUnread(ctx, it) } }
            com.naanumv.sms.notify.BadgeSync.refreshAsync(ctx)
            if (adapter.selected.isNotEmpty()) clearSelection()
            binding.list.announceForAccessibility(getString(R.string.marked_unread))
        }
    }

    /** Marks the given conversations read, or all of them when [threadIds] is null. */
    private fun markRead(threadIds: List<Long>?) {
        if (!DefaultSms.isDefault(this)) {
            DefaultSms.explain(this, roleLauncher)
            return
        }
        val ctx = applicationContext
        lifecycleScope.launch {
            withContext(Dispatchers.IO) {
                if (threadIds == null) SmsRepository.markAllRead(ctx)
                else SmsRepository.markThreadsRead(ctx, threadIds)
            }
            // The app icon count drops straight away.
            Notifier.cancel(ctx, threadIds ?: allRows.map { it.conversation.threadId })
            if (adapter.selected.isNotEmpty()) clearSelection()
            binding.list.announceForAccessibility(getString(R.string.marked_read))
        }
    }

    private fun confirmDelete(threadIds: List<Long>) {
        if (threadIds.isEmpty()) return
        if (!DefaultSms.isDefault(this)) {
            DefaultSms.explain(this, roleLauncher)
            return
        }
        val n = threadIds.size
        MaterialAlertDialogBuilder(this)
            .setTitle(resources.getQuantityString(R.plurals.delete_conversations_title, n, n))
            .setMessage(R.string.cannot_undo)
            .setPositiveButton(R.string.delete) { _, _ ->
                val ctx = applicationContext
                lifecycleScope.launch {
                    withContext(Dispatchers.IO) { SmsRepository.deleteThreads(ctx, threadIds) }
                    Notifier.cancel(ctx, threadIds)
                    adapter.selected.clear()
                    updateSelectionUi()
                    Toast.makeText(ctx, resources.getQuantityString(R.plurals.deleted_conversations, n, n), Toast.LENGTH_SHORT).show()
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    // ---- Row actions ----

    override fun onOpen(row: ConversationRow) {
        startActivity(ConversationActivity.intent(this, row.conversation.threadId, row.conversation.address))
    }

    override fun onToggle(row: ConversationRow) {
        val id = row.conversation.threadId
        val nowSelected = if (id in adapter.selected) {
            adapter.selected.remove(id); false
        } else {
            adapter.selected.add(id); true
        }
        adapter.refreshSelection()
        updateSelectionUi()
        val count = adapter.selected.size
        val said = getString(if (nowSelected) R.string.selected else R.string.not_selected) +
            if (count > 0) ". " + resources.getQuantityString(R.plurals.selected_count, count, count) else ""
        binding.list.announceForAccessibility(said)
    }

    override fun onDelete(row: ConversationRow) = confirmDelete(listOf(row.conversation.threadId))

    override fun onMarkRead(row: ConversationRow) = markRead(listOf(row.conversation.threadId))

    override fun onMarkUnread(row: ConversationRow) = markUnread(listOf(row.conversation.threadId))

    override fun onCall(row: ConversationRow) = caller.call(row.conversation.address)

    override fun onCopyCode(code: String) = MessageActions.copyCode(this, code)

    override fun onSpam(row: ConversationRow) = if (row.spam) notSpam(listOf(row)) else confirmSpam(listOf(row))

    /**
     * Moves chats to Spam after asking. Nothing is deleted; their new messages are still saved,
     * without notifications, and Not spam brings them back.
     */
    private fun confirmSpam(rows: List<ConversationRow>) {
        if (rows.isEmpty()) return
        val title = rows.singleOrNull()?.let { getString(R.string.spam_confirm_one, it.name) }
            ?: resources.getQuantityString(R.plurals.spam_confirm_many, rows.size, rows.size)
        com.google.android.material.dialog.MaterialAlertDialogBuilder(this)
            .setTitle(title)
            .setMessage(if (rows.any { it.known }) R.string.spam_confirm_contact else R.string.spam_confirm_text)
            .setPositiveButton(R.string.move_to_spam) { _, _ ->
                rows.forEach { r ->
                    val people = r.conversation.addresses.ifEmpty { listOf(r.conversation.address) }
                    Spam.add(this, people, r.name, blocked = false)
                    Notifier.cancel(this, r.conversation.threadId)
                }
                if (adapter.selected.isNotEmpty()) adapter.selected.clear()
                binding.list.announceForAccessibility(resources.getQuantityString(R.plurals.moved_to_spam, rows.size, rows.size))
                reload()
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun notSpam(rows: List<ConversationRow>) {
        rows.forEach { r -> Spam.remove(this, Recipients.groupKey(r.conversation.addresses.ifEmpty { listOf(r.conversation.address) })) }
        if (adapter.selected.isNotEmpty()) adapter.selected.clear()
        binding.list.announceForAccessibility(resources.getQuantityString(R.plurals.back_from_spam, rows.size, rows.size))
        reload()
    }

    override fun onPin(row: ConversationRow) {
        val pin = !row.pinned
        Prefs.setPinned(this, row.conversation.threadId, pin)
        binding.list.announceForAccessibility(getString(if (pin) R.string.pinned_done else R.string.unpinned_done, row.name))
        reload()
    }

    /** Pins the selected conversations, or unpins them when all are already pinned. */
    private fun pinSelected() {
        val chosen = adapter.items.filter { it.conversation.threadId in adapter.selected }
        val pin = chosen.any { !it.pinned }
        chosen.forEach { Prefs.setPinned(this, it.conversation.threadId, pin) }
        adapter.selected.clear()
        binding.list.announceForAccessibility(getString(if (pin) R.string.pinned_many else R.string.unpinned_many))
        reload()
    }
}
