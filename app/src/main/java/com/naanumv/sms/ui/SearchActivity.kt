package com.naanumv.sms.ui

import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity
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

/** Finds conversations by contact name or number, and messages by their words. */
class SearchActivity : AppCompatActivity() {
    private lateinit var binding: ActivitySearchBinding
    private lateinit var results: SimpleRowAdapter
    private var job: Job? = null
    private val threads = HashMap<String, Pair<Long, String>>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivitySearchBinding.inflate(layoutInflater)
        setContentView(binding.root)

        binding.toolbar.setNavigationOnClickListener { finish() }
        results = SimpleRowAdapter(getString(R.string.action_open)) { row ->
            threads[row.key]?.let { (thread, address) ->
                startActivity(ConversationActivity.intent(this, thread, address))
            }
        }
        binding.results.layoutManager = LinearLayoutManager(this)
        binding.results.adapter = results
        binding.searchInput.doAfterTextChanged { search(it?.toString().orEmpty().trim()) }
        binding.searchInput.requestFocus()
    }

    private fun search(text: String) {
        job?.cancel()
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
                val keys = HashMap<String, Pair<Long, String>>()
                // Conversations whose contact name or number matches.
                SmsRepository.conversations(ctx).forEach { c ->
                    val name = Contacts.displayName(ctx, c.address)
                    if (name.contains(text, ignoreCase = true) || c.address.contains(text)) {
                        val key = "t${c.threadId}"
                        keys[key] = c.threadId to c.address
                        val time = Format.shortTime(ctx, c.date)
                        rows.add(
                            SimpleRow(key, name, c.snippet, time, Contacts.lookup(ctx, c.address).photoUri,
                                getString(R.string.result_conversation_spoken, name, c.snippet, time))
                        )
                    }
                }
                // Messages containing the words.
                SmsRepository.search(ctx, text).forEach { m ->
                    val name = Contacts.displayName(ctx, m.address)
                    val key = "m${m.id}"
                    keys[key] = m.threadId to m.address
                    val time = Format.shortTime(ctx, m.date)
                    val who = if (m.isIncoming) name else getString(R.string.you)
                    rows.add(
                        SimpleRow(key, name, m.body, time, Contacts.lookup(ctx, m.address).photoUri,
                            getString(R.string.result_message_spoken, name, who, m.body, time))
                    )
                }
                rows to keys
            }
            threads.clear()
            threads.putAll(found.second)
            results.submit(found.first)
            val n = found.first.size
            binding.searchStatus.text =
                if (n == 0) getString(R.string.no_results) else resources.getQuantityString(R.plurals.result_count, n, n)
        }
    }
}
