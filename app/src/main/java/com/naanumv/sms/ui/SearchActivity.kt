package com.naanumv.sms.ui

import android.os.Bundle
import androidx.core.widget.doAfterTextChanged
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import com.naanumv.sms.R
import com.naanumv.sms.data.Contacts
import com.naanumv.sms.data.SmsRepository
import com.naanumv.sms.databinding.ActivitySearchBinding
import com.naanumv.sms.util.Format
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Searches every conversation: contacts by name or number, and messages by their words
 * (English or Dhivehi). A message result opens its chat at that message, with the words marked.
 */
class SearchActivity : BaseActivity() {
    private class Target(val threadId: Long, val address: String, val messageId: Long)

    private lateinit var binding: ActivitySearchBinding
    private lateinit var results: SimpleRowAdapter
    private var job: Job? = null
    private val targets = HashMap<String, Target>()
    private var query = ""

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivitySearchBinding.inflate(layoutInflater)
        setContentView(binding.root)

        binding.toolbar.setNavigationOnClickListener { finish() }
        results = SimpleRowAdapter(getString(R.string.action_open), { row ->
            targets[row.key]?.let { t ->
                startActivity(
                    if (t.messageId >= 0) ConversationActivity.intentAt(this, t.threadId, t.address, t.messageId, query)
                    else ConversationActivity.intent(this, t.threadId, t.address)
                )
            }
        })
        binding.results.layoutManager = LinearLayoutManager(this)
        binding.results.adapter = results
        binding.searchInput.doAfterTextChanged { search(it?.toString().orEmpty().trim()) }
        binding.searchInput.requestFocus()
    }

    private fun search(text: String) {
        job?.cancel()
        query = text
        if (text.isEmpty()) {
            results.submit(emptyList())
            binding.searchStatus.text = ""
            return
        }
        val ctx = applicationContext
        job = lifecycleScope.launch {
            delay(300)
            val found = withContext(Dispatchers.IO) {
                val rows = ArrayList<SimpleRow>()
                val keys = HashMap<String, Target>()
                // Conversations whose contact name or number matches.
                SmsRepository.conversations(ctx).forEach { c ->
                    val name = Contacts.displayName(ctx, c.address)
                    if (name.contains(text, ignoreCase = true) || c.address.contains(text)) {
                        val key = "t${c.threadId}"
                        keys[key] = Target(c.threadId, c.address, -1L)
                        val time = Format.shortTime(ctx, c.date)
                        rows.add(
                            SimpleRow(key, name, c.snippet, time, Contacts.lookup(ctx, c.address).photoUri,
                                getString(R.string.result_conversation_spoken, name, c.snippet, time))
                        )
                    }
                }
                // Messages holding the words, each showing which conversation it is in.
                SmsRepository.search(ctx, text).forEach { m ->
                    val name = Contacts.displayName(ctx, m.address)
                    val key = "m${m.id}"
                    keys[key] = Target(m.threadId, m.address, m.id)
                    val time = Format.shortTime(ctx, m.date)
                    val who = if (m.isIncoming) name else getString(R.string.you)
                    rows.add(
                        SimpleRow(key, name, m.body, time, Contacts.lookup(ctx, m.address).photoUri,
                            getString(R.string.result_message_spoken, name, who, m.body, time))
                    )
                }
                rows to keys
            }
            targets.clear()
            targets.putAll(found.second)
            results.submit(found.first)
            val n = found.first.size
            binding.searchStatus.text =
                if (n == 0) getString(R.string.no_results) else resources.getQuantityString(R.plurals.result_count, n, n)
        }
    }
}
