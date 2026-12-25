package com.naanumv.sms.ui

import android.os.Bundle
import androidx.lifecycle.lifecycleScope
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.naanumv.sms.R
import com.naanumv.sms.data.SmsRepository
import com.naanumv.sms.data.Spam
import com.naanumv.sms.databinding.ActivityPageBinding
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Settings > Spam and blocked > the list: every blocked number and spam chat, each with Not spam. */
class SpamListActivity : BaseActivity() {
    private lateinit var binding: ActivityPageBinding
    private lateinit var page: Page

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityPageBinding.inflate(layoutInflater)
        setContentView(binding.root)
        binding.toolbar.setTitle(R.string.spam_list_title)
        binding.toolbar.setNavigationOnClickListener { finish() }
        page = Page(binding.content)
    }

    override fun onResume() {
        super.onResume()
        build()
    }

    private fun build() {
        page.clear()
        val entries = Spam.all(this)
        if (entries.isEmpty()) {
            page.note(getString(R.string.spam_list_empty))
            return
        }
        page.note(resources.getQuantityString(R.plurals.spam_list_count, entries.size, entries.size))
        entries.forEach { e ->
            val back = getString(if (e.blocked) R.string.unblock_number else R.string.not_spam)
            val actions = listOf(
                getString(R.string.open_chat) to { openChat(e) },
                back to { restore(e) },
            )
            page.row(
                e.name,
                listOfNotNull(e.addresses.singleOrNull()?.takeIf { it != e.name }, getString(if (e.blocked) R.string.spam_blocked else R.string.spam_marked))
                    .joinToString(" · "),
                getString(R.string.action_person_options),
                actions,
            ) {
                MaterialAlertDialogBuilder(this)
                    .setTitle(e.name)
                    .setItems(actions.map { it.first }.toTypedArray()) { _, which -> actions[which].second() }
                    .setNegativeButton(R.string.cancel, null)
                    .show()
            }
        }
    }

    private fun restore(e: Spam.Entry) {
        Spam.remove(this, e.key)
        binding.root.announceForAccessibility(getString(R.string.restored_from_spam, e.name))
        build()
    }

    private fun openChat(e: Spam.Entry) {
        val ctx = applicationContext
        lifecycleScope.launch {
            val thread = withContext(Dispatchers.IO) {
                if (e.addresses.size == 1) SmsRepository.threadIdFor(ctx, e.addresses[0])
                else SmsRepository.threadIdFor(ctx, e.addresses.toSet())
            }
            startActivity(ConversationActivity.intent(ctx, thread, e.addresses.firstOrNull().orEmpty()))
        }
    }
}
