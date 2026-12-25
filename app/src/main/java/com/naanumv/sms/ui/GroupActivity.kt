package com.naanumv.sms.ui

import android.content.Context
import android.database.ContentObserver
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Telephony
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import android.util.TypedValue
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.naanumv.sms.R
import com.naanumv.sms.data.Broadcast
import com.naanumv.sms.data.Group
import com.naanumv.sms.data.GroupDelivery
import com.naanumv.sms.data.Groups
import com.naanumv.sms.data.MessageState
import com.naanumv.sms.data.Sims
import com.naanumv.sms.data.SmsRepository
import com.naanumv.sms.databinding.ActivityGroupBinding
import com.naanumv.sms.mms.MmsPart
import com.naanumv.sms.mms.MmsStore
import com.naanumv.sms.mms.MmsTransport
import com.naanumv.sms.send.SmsSender
import com.naanumv.sms.util.Format
import com.naanumv.sms.util.Prefs
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * A group's messages. Each message goes to every person as their own SMS, and shows how many
 * got it: delivered, waiting and not sent. Replies come back in each person's own chat.
 */
class GroupActivity : BaseActivity() {
    companion object {
        const val EXTRA_GROUP = "group_id"

        fun confirmDelete(context: Context, groupId: Long, done: () -> Unit) {
            val group = Groups.get(context, groupId) ?: return
            MaterialAlertDialogBuilder(context)
                .setTitle(context.getString(R.string.delete_group_title, group.name))
                .setMessage(R.string.delete_group_text)
                .setPositiveButton(R.string.delete) { _, _ ->
                    Groups.delete(context, groupId)
                    done()
                }
                .setNegativeButton(R.string.cancel, null)
                .show()
        }
    }

    private class Row(val broadcast: Broadcast, val delivery: GroupDelivery)

    private lateinit var binding: ActivityGroupBinding
    private lateinit var composer: ComposerController
    private var group: Group? = null
    private var rows: List<Row> = emptyList()
    private val handler = Handler(Looper.getMainLooper())
    private val reloadTask = Runnable { reload() }
    private var lastDelivered = -1

    private val observer = object : ContentObserver(handler) {
        override fun onChange(selfChange: Boolean) {
            handler.removeCallbacks(reloadTask)
            handler.postDelayed(reloadTask, 400)
        }
    }

    private inner class Holder(view: View) : RecyclerView.ViewHolder(view) {
        val body: TextView = view.findViewById(R.id.body)
        val meta: TextView = view.findViewById(R.id.meta)
        val actionIds = mutableListOf<Int>()
    }

    private val adapter = object : RecyclerView.Adapter<Holder>() {
        override fun getItemCount() = rows.size

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
            Holder(LayoutInflater.from(parent.context).inflate(R.layout.item_message_out, parent, false))

        override fun onBindViewHolder(holder: Holder, position: Int) = bindRow(holder, rows[position])
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityGroupBinding.inflate(layoutInflater)
        setContentView(binding.root)
        binding.toolbar.setNavigationIcon(R.drawable.ic_arrow_back)
        binding.toolbar.setNavigationContentDescription(R.string.back)
        binding.toolbar.setNavigationOnClickListener { finish() }
        binding.toolbar.inflateMenu(R.menu.group)
        binding.toolbar.setOnMenuItemClickListener {
            val id = group?.id ?: return@setOnMenuItemClickListener false
            when (it.itemId) {
                R.id.action_edit_group -> startActivity(GroupEditActivity.intent(this, id))
                R.id.action_delete_group -> confirmDelete(this, id) { finish() }
                else -> return@setOnMenuItemClickListener false
            }
            true
        }
        binding.list.layoutManager = LinearLayoutManager(this).apply { stackFromEnd = true }
        binding.list.adapter = adapter
        composer = ComposerController(this, binding.composer, { group?.members?.map { it.number }.orEmpty() }) { text, subId, files -> send(text, subId, files) }
    }

    override fun onStart() {
        super.onStart()
        group = Groups.get(this, intent.getLongExtra(EXTRA_GROUP, -1L))
        val g = group ?: run { finish(); return }
        val people = resources.getQuantityString(R.plurals.people_count, g.members.size, g.members.size)
        binding.toolbar.title = g.name
        binding.toolbar.subtitle = people
        title = getString(R.string.group_title_spoken, g.name, people)
        composer.refresh()
        contentResolver.registerContentObserver(Telephony.Sms.CONTENT_URI, true, observer)
        contentResolver.registerContentObserver(MmsStore.CONTENT_URI, true, observer)
        reload()
    }

    override fun onStop() {
        super.onStop()
        contentResolver.unregisterContentObserver(observer)
        handler.removeCallbacks(reloadTask)
    }

    private fun reload() {
        val g = group ?: return
        val ctx = applicationContext
        lifecycleScope.launch {
            val loaded = withContext(Dispatchers.IO) {
                Groups.broadcasts(ctx, g.id).map { Row(it, Groups.delivery(ctx, it, g)) }
            }
            val atBottom = !binding.list.canScrollVertically(1)
            val grew = loaded.size > rows.size
            rows = loaded
            adapter.notifyDataSetChanged()
            binding.emptyView.visibility = if (rows.isEmpty()) View.VISIBLE else View.GONE
            if (atBottom || grew) binding.list.scrollToPosition(rows.size - 1)
            // Say when more people have got the newest message.
            val newest = rows.lastOrNull()?.delivery
            if (newest != null && lastDelivered >= 0 && newest.delivered > lastDelivered && !grew) {
                binding.list.announceForAccessibility(summary(newest))
            }
            lastDelivered = newest?.delivered ?: -1
        }
    }

    /**
     * Sends to everyone in the group, or only to [to] when trying again for some. Each person
     * gets their own SMS, or their own MMS when there are attachments.
     */
    private fun send(text: String, subId: Int, files: List<MmsPart> = emptyList(), to: List<String>? = null): Boolean {
        val g = group ?: return false
        val ctx = applicationContext
        val numbers = to ?: g.members.map { it.number }
        lifecycleScope.launch {
            withContext(Dispatchers.IO) {
                val sent = if (files.isEmpty()) SmsSender.send(ctx, numbers, text, subId)
                else numbers.mapNotNull { MmsTransport.send(ctx, listOf(it), text, files, subId) }
                Groups.addBroadcast(ctx, Broadcast(System.currentTimeMillis(), g.id, text, System.currentTimeMillis(), sent))
            }
            lastDelivered = 0
            reload()
        }
        return true
    }

    /** "Delivered to 5 of 8 · 2 waiting · 1 not sent" */
    private fun summary(d: GroupDelivery): String {
        val parts = mutableListOf<String>()
        if (Prefs.deliveryReports(this)) {
            parts.add(getString(R.string.group_delivered, d.delivered, d.total))
            val waiting = d.sent + d.sending
            if (waiting > 0) parts.add(resources.getQuantityString(R.plurals.group_waiting, waiting, waiting))
        } else {
            parts.add(getString(R.string.group_sent, d.delivered + d.sent, d.total))
            if (d.sending > 0) parts.add(resources.getQuantityString(R.plurals.group_waiting, d.sending, d.sending))
        }
        if (d.failed > 0) parts.add(resources.getQuantityString(R.plurals.group_failed, d.failed, d.failed))
        if (d.unknown > 0) parts.add(resources.getQuantityString(R.plurals.group_unknown, d.unknown, d.unknown))
        return parts.joinToString(" · ")
    }

    private fun bindRow(h: Holder, row: Row) {
        val time = Format.shortTime(this, row.broadcast.date)
        val status = summary(row.delivery)
        h.body.text = row.broadcast.body
        h.body.setTextSize(TypedValue.COMPLEX_UNIT_SP, Prefs.textSize(this))
        h.meta.text = getString(R.string.group_meta, time, status)
        h.itemView.contentDescription = getString(R.string.group_message_spoken, row.broadcast.body, time, status)
        h.itemView.setOnClickListener { showDelivery(row) }
        A11y.setClickLabel(h.itemView, getString(R.string.action_show_delivery))
        A11y.setActions(h.itemView, h.actionIds, actionsFor(row))
    }

    private fun actionsFor(row: Row): List<Pair<String, () -> Unit>> {
        val text = row.broadcast.body
        val list = mutableListOf<Pair<String, () -> Unit>>()
        val failed = failedAddresses(row)
        if (failed.isNotEmpty()) {
            list.add(resources.getQuantityString(R.plurals.retry_failed, failed.size, failed.size) to {
                send(text, composer.subId, to = failed)
            })
        }
        list.add(getString(R.string.copy_text) to { MessageActions.copy(this, text, resources.getQuantityString(R.plurals.copied, 1, 1)) })
        list.add(getString(R.string.share) to { MessageActions.share(this, text) })
        list.add(getString(R.string.forward) to { MessageActions.forward(this, text) })
        list.add(getString(R.string.remove_from_list) to {
            Groups.removeBroadcast(this, row.broadcast.id)
            reload()
        })
        return list
    }

    private fun failedAddresses(row: Row): List<String> =
        row.broadcast.sent.zip(row.delivery.people)
            .filter { it.second.second == MessageState.FAILED || it.second.second == MessageState.NOT_DELIVERED }
            .map { it.first.address }

    /**
     * Who got the message. Tapping someone who didn't get it sends it to them again;
     * tapping anyone else opens their own chat.
     */
    private fun showDelivery(row: Row) {
        val people = row.broadcast.sent.zip(row.delivery.people)
        val sims = Sims.active(this)
        val labels = people.map { (sent, person) ->
            val (name, state) = person
            val status = state?.let { MessageAdapter.statusText(this, it) } ?: getString(R.string.status_unknown)
            val line = if (state == MessageState.FAILED || state == MessageState.NOT_DELIVERED) getString(R.string.person_status_retry, name, status)
            else getString(R.string.person_status, name, status)
            // With two SIMs, say which SIM each person's message went from.
            val sim = sims.takeIf { it.size > 1 }?.firstOrNull { it.subId == sent.subId }
            if (sim != null) getString(R.string.person_status_sim, line, sim.shortLabel(this)) else line
        }.toTypedArray()
        val options = actionsFor(row)
        val failed = failedAddresses(row)
        val dialog = MaterialAlertDialogBuilder(this)
            .setTitle(summary(row.delivery))
            .setItems(labels) { _, which ->
                val (sent, person) = people[which]
                if (person.second == MessageState.FAILED || person.second == MessageState.NOT_DELIVERED) {
                    send(row.broadcast.body, composer.subId, to = listOf(sent.address))
                    binding.list.announceForAccessibility(getString(R.string.sending_again_to, person.first))
                } else {
                    startActivity(ConversationActivity.intent(this, SmsRepository.threadIdFor(this, sent.address), sent.address))
                }
            }
            .setPositiveButton(R.string.ok, null)
            .setNeutralButton(R.string.more) { _, _ ->
                MaterialAlertDialogBuilder(this)
                    .setTitle(R.string.message_options)
                    .setItems(options.map { it.first }.toTypedArray()) { _, which -> options[which].second() }
                    .setNegativeButton(R.string.cancel, null)
                    .show()
            }
        if (failed.isNotEmpty()) {
            dialog.setNegativeButton(resources.getQuantityString(R.plurals.retry_failed, failed.size, failed.size)) { _, _ ->
                send(row.broadcast.body, composer.subId, to = failed)
            }
        }
        dialog.show()
    }
}
