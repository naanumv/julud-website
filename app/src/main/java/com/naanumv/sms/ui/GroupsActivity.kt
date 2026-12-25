package com.naanumv.sms.ui

import android.content.Intent
import android.os.Bundle
import android.view.View
import androidx.recyclerview.widget.LinearLayoutManager
import com.naanumv.sms.R
import com.naanumv.sms.data.Groups
import com.naanumv.sms.databinding.ActivityGroupsBinding

/** Saved groups: lists of people who get one message together, each as their own SMS. */
class GroupsActivity : BaseActivity() {
    private lateinit var binding: ActivityGroupsBinding
    private lateinit var adapter: SimpleRowAdapter

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityGroupsBinding.inflate(layoutInflater)
        setContentView(binding.root)
        binding.toolbar.setNavigationOnClickListener { finish() }
        adapter = SimpleRowAdapter(getString(R.string.action_open), { row -> open(row.key.toLong()) }) { row ->
            val id = row.key.toLong()
            listOf(
                getString(R.string.edit_group) to { startActivity(GroupEditActivity.intent(this, id)) },
                getString(R.string.delete_group) to { GroupActivity.confirmDelete(this, id) { load() } },
            )
        }
        binding.list.layoutManager = LinearLayoutManager(this)
        binding.list.adapter = adapter
        binding.fabNew.setOnClickListener { startActivity(GroupEditActivity.intent(this, 0L)) }
    }

    override fun onStart() {
        super.onStart()
        load()
    }

    private fun open(id: Long) = startActivity(Intent(this, GroupActivity::class.java).putExtra(GroupActivity.EXTRA_GROUP, id))

    private fun load() {
        val groups = Groups.all(this)
        adapter.submit(groups.map { g ->
            val people = resources.getQuantityString(R.plurals.people_count, g.members.size, g.members.size)
            val names = g.members.joinToString(", ") { it.name }
            SimpleRow(
                key = g.id.toString(),
                title = g.name,
                text = names,
                time = people,
                photoUri = null,
                description = getString(R.string.group_row_spoken, g.name, people, names),
            )
        })
        binding.emptyView.visibility = if (groups.isEmpty()) View.VISIBLE else View.GONE
    }
}
