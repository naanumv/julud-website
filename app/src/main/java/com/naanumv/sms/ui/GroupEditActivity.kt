package com.naanumv.sms.ui

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.widget.Toast
import com.naanumv.sms.R
import com.naanumv.sms.data.Group
import com.naanumv.sms.data.Groups
import com.naanumv.sms.databinding.ActivityGroupEditBinding

/** Makes a new group or changes one: its name and its people. */
class GroupEditActivity : BaseActivity() {
    companion object {
        private const val EXTRA_GROUP = "group_id"

        /** [groupId] 0 makes a new group. */
        fun intent(context: Context, groupId: Long): Intent =
            Intent(context, GroupEditActivity::class.java).putExtra(EXTRA_GROUP, groupId)
    }

    private lateinit var binding: ActivityGroupEditBinding
    private lateinit var picker: RecipientPicker
    private var groupId = 0L

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityGroupEditBinding.inflate(layoutInflater)
        setContentView(binding.root)
        binding.toolbar.setNavigationOnClickListener { finish() }
        picker = RecipientPicker(this, binding.recipients, binding.suggestions, allowGroups = false)

        groupId = intent.getLongExtra(EXTRA_GROUP, 0L)
        val existing = Groups.get(this, groupId)
        if (existing != null) {
            binding.toolbar.setTitle(R.string.edit_group)
            title = getString(R.string.edit_group)
            if (savedInstanceState == null) {
                binding.groupName.setText(existing.name)
                existing.members.forEach { picker.add(it.number, it.name, announce = false) }
            }
        } else {
            groupId = 0L
            title = getString(R.string.new_group)
        }
        binding.saveButton.setOnClickListener { save() }
    }

    private fun save() {
        picker.addTyped()
        val name = binding.groupName.text?.toString()?.trim().orEmpty()
        val problem = when {
            name.isEmpty() -> R.string.group_needs_name
            picker.isEmpty -> R.string.group_needs_people
            else -> 0
        }
        if (problem != 0) {
            val text = getString(problem)
            Toast.makeText(this, text, Toast.LENGTH_SHORT).show()
            binding.root.announceForAccessibility(text)
            if (name.isEmpty()) binding.groupName.requestFocus() else picker.focus()
            return
        }
        Groups.save(this, Group(groupId, name, picker.members))
        Toast.makeText(this, getString(R.string.group_saved, name), Toast.LENGTH_SHORT).show()
        finish()
    }
}
