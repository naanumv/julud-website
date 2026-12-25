package com.naanumv.sms.ui

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.provider.ContactsContract.CommonDataKinds.Phone
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityNodeInfo
import androidx.activity.result.contract.ActivityResultContract
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.widget.doAfterTextChanged
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.naanumv.sms.R
import com.naanumv.sms.data.Member
import com.naanumv.sms.databinding.ActivityContactPickerBinding
import com.naanumv.sms.databinding.ItemConversationBinding
import com.naanumv.sms.util.Recipients
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Pick several people at once from the phone's contacts, inside the app: search by name or
 * number, tick as many as needed, or add a typed number. Done (or Back) returns the ticks.
 */
class ContactPickerActivity : BaseActivity() {
    /** Starts the picker with the people already chosen ticked; returns everyone ticked. */
    class Pick : ActivityResultContract<List<Member>, List<Member>?>() {
        override fun createIntent(context: Context, input: List<Member>): Intent =
            Intent(context, ContactPickerActivity::class.java)
                .putExtra(EXTRA_NUMBERS, input.map { it.number }.toTypedArray())
                .putExtra(EXTRA_NAMES, input.map { it.name }.toTypedArray())

        override fun parseResult(resultCode: Int, intent: Intent?): List<Member>? {
            if (resultCode != Activity.RESULT_OK || intent == null) return null
            val numbers = intent.getStringArrayExtra(EXTRA_NUMBERS).orEmpty()
            val names = intent.getStringArrayExtra(EXTRA_NAMES).orEmpty()
            return numbers.mapIndexed { i, n -> Member(n, names.getOrNull(i) ?: n) }
        }
    }

    private class Entry(val name: String, val number: String, val label: String, val photoUri: String?)

    private class Holder(val ui: ItemConversationBinding) : RecyclerView.ViewHolder(ui.root)

    private lateinit var binding: ActivityContactPickerBinding
    private var contacts: List<Entry> = emptyList()
    private var shown: List<Entry> = emptyList()
    private val chosen = LinkedHashMap<String, String>()

    private val permission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) load() else binding.emptyView.apply {
            setText(R.string.contacts_permission_needed)
            visibility = View.VISIBLE
        }
    }

    private val adapter = object : RecyclerView.Adapter<Holder>() {
        override fun getItemCount() = shown.size

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
            Holder(ItemConversationBinding.inflate(LayoutInflater.from(parent.context), parent, false))

        override fun onBindViewHolder(holder: Holder, position: Int) = bind(holder, shown[position])
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityContactPickerBinding.inflate(layoutInflater)
        setContentView(binding.root)
        val numbers = intent.getStringArrayExtra(EXTRA_NUMBERS).orEmpty()
        val names = intent.getStringArrayExtra(EXTRA_NAMES).orEmpty()
        numbers.forEachIndexed { i, n -> chosen[n] = names.getOrNull(i) ?: n }

        binding.toolbar.setNavigationOnClickListener { finishWithResult() }
        binding.list.layoutManager = LinearLayoutManager(this)
        binding.list.adapter = adapter
        binding.searchInput.doAfterTextChanged { filter() }
        binding.addNumber.setOnClickListener { addTyped() }
        binding.searchInput.setOnEditorActionListener { _, _, _ ->
            addTyped()
            true
        }
        binding.doneButton.setOnClickListener { finishWithResult() }
        onBackPressedDispatcher.addCallback(this, object : androidx.activity.OnBackPressedCallback(true) {
            override fun handleOnBackPressed() = finishWithResult()
        })
        updateCount(announce = false)

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED) load()
        else permission.launch(Manifest.permission.READ_CONTACTS)
    }

    private fun load() {
        val ctx = applicationContext
        lifecycleScope.launch {
            contacts = withContext(Dispatchers.IO) { readContacts(ctx) }
            filter()
        }
    }

    private fun readContacts(context: Context): List<Entry> {
        val list = ArrayList<Entry>()
        val seen = HashSet<String>()
        try {
            context.contentResolver.query(
                Phone.CONTENT_URI,
                arrayOf(Phone.DISPLAY_NAME, Phone.NUMBER, Phone.TYPE, Phone.LABEL, Phone.PHOTO_THUMBNAIL_URI),
                null, null, "${Phone.DISPLAY_NAME} COLLATE NOCASE ASC"
            )?.use { c ->
                while (c.moveToNext()) {
                    val number = c.getString(1) ?: continue
                    val name = c.getString(0) ?: number
                    if (!seen.add(name + "|" + number.filter { it.isDigit() })) continue
                    val label = Phone.getTypeLabel(context.resources, c.getInt(2), c.getString(3)).toString()
                    list.add(Entry(name, number, label, c.getString(4)))
                }
            }
        } catch (e: Exception) {
            // Nothing to show.
        }
        return list
    }

    private fun filter() {
        val q = binding.searchInput.text?.toString()?.trim().orEmpty()
        val digits = q.filter { it.isDigit() }
        shown = if (q.isEmpty()) contacts else contacts.filter {
            it.name.contains(q, ignoreCase = true) || (digits.isNotEmpty() && it.number.filter { d -> d.isDigit() }.contains(digits))
        }
        adapter.notifyDataSetChanged()
        val typedNumber = Recipients.looksLikeNumber(q)
        val wasShown = binding.addNumber.visibility == View.VISIBLE
        binding.addNumber.visibility = if (typedNumber) View.VISIBLE else View.GONE
        if (typedNumber) binding.addNumber.text = getString(R.string.add_number, q)
        if (typedNumber && !wasShown) binding.addNumber.announceForAccessibility(getString(R.string.add_number_available, q))
        binding.emptyView.visibility = if (shown.isEmpty() && !typedNumber) View.VISIBLE else View.GONE
        binding.emptyView.setText(if (contacts.isEmpty()) R.string.no_contacts else R.string.no_contacts_match)
    }

    private fun bind(h: Holder, e: Entry) {
        val ui = h.ui
        val ticked = chosen.containsKey(e.number)
        Avatars.bind(ui.avatarInitial, ui.avatarPhoto, e.name, e.number, e.photoUri)
        ui.selectedCheck.visibility = if (ticked) View.VISIBLE else View.GONE
        ui.pinIcon.visibility = View.GONE
        ui.statusIcon.visibility = View.GONE
        ui.unreadBadge.visibility = View.GONE
        ui.time.text = ""
        ui.name.text = e.name
        ui.snippet.text = getString(R.string.suggestion_line, e.label, e.number)
        ui.root.isActivated = ticked
        ui.root.contentDescription = getString(R.string.suggestion_spoken, e.name, e.label, e.number)
        // Read as a tick box: "Aisha, mobile, 7771234, checked".
        ui.root.accessibilityDelegate = object : View.AccessibilityDelegate() {
            override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfo) {
                super.onInitializeAccessibilityNodeInfo(host, info)
                info.isCheckable = true
                info.isChecked = chosen.containsKey(e.number)
            }
        }
        ui.root.setOnClickListener {
            if (chosen.remove(e.number) == null) chosen[e.number] = e.name
            adapter.notifyItemChanged(h.bindingAdapterPosition)
            updateCount(announce = true)
        }
        ui.root.setOnLongClickListener(null)
        ui.root.isLongClickable = false
    }

    private fun addTyped() {
        val q = binding.searchInput.text?.toString()?.trim().orEmpty()
        if (!Recipients.looksLikeNumber(q)) return
        chosen[q] = q
        binding.searchInput.setText("")
        updateCount(announce = false)
        binding.searchInput.announceForAccessibility(getString(R.string.recipient_added, q) + " " + countText())
    }

    private fun countText(): String = resources.getQuantityString(R.plurals.selected_count, chosen.size, chosen.size)

    private fun updateCount(announce: Boolean) {
        binding.toolbar.subtitle = countText()
        binding.doneButton.text = if (chosen.isEmpty()) getString(R.string.done)
        else resources.getQuantityString(R.plurals.add_people, chosen.size, chosen.size)
        if (announce) binding.list.announceForAccessibility(countText())
    }

    private fun finishWithResult() {
        setResult(
            Activity.RESULT_OK,
            Intent().putExtra(EXTRA_NUMBERS, chosen.keys.toTypedArray()).putExtra(EXTRA_NAMES, chosen.values.toTypedArray())
        )
        finish()
    }

    companion object {
        private const val EXTRA_NUMBERS = "numbers"
        private const val EXTRA_NAMES = "names"
    }
}
