package com.naanumv.sms.ui

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.Ringtone
import android.media.RingtoneManager
import android.net.Uri
import android.os.Bundle
import android.view.Menu
import android.view.MenuItem
import android.view.View
import android.widget.LinearLayout
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.lifecycle.lifecycleScope
import com.google.android.material.radiobutton.MaterialRadioButton
import com.naanumv.sms.R
import com.naanumv.sms.databinding.ActivityPageBinding
import com.naanumv.sms.notify.ChatAlerts
import com.naanumv.sms.notify.SoundLibrary
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Choosing a sound (owner, 2026-12-27), for a kind of chat or one chat: one list to choose from, each sound played when
 * it is tapped, kept only with Done. At the top, "Add a sound from your phone" opens the phone's files (internal memory,
 * memory card, any folder). Then no sound, the MV SMS sounds, the sounds added, and the phone's own notification sounds.
 * Each is a radio button, so a screen reader says which is chosen.
 */
class SoundPickerActivity : BaseActivity() {
    private lateinit var binding: ActivityPageBinding
    private lateinit var page: Page
    private lateinit var slot: String
    private var chosen: Uri? = null
    private var chosenSet = false
    private val radios = mutableListOf<Pair<Uri?, MaterialRadioButton>>()
    private var playing: Ringtone? = null

    private val pickFile = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri == null) return@registerForActivityResult
        val ctx = applicationContext
        lifecycleScope.launch {
            val added = withContext(Dispatchers.IO) { SoundLibrary.add(ctx, uri) }
            if (added == null) {
                Toast.makeText(this@SoundPickerActivity, R.string.sound_add_failed, Toast.LENGTH_LONG).show()
                return@launch
            }
            // The new sound chosen and played at once; Done keeps it.
            chosen = added.uri; chosenSet = true
            build()
            play(added.uri)
            binding.root.announceForAccessibility(getString(R.string.sound_added, added.name))
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityPageBinding.inflate(layoutInflater)
        setContentView(binding.root)
        slot = intent.getStringExtra(EXTRA_SLOT) ?: run { finish(); return }
        binding.toolbar.title = intent.getStringExtra(EXTRA_TITLE) ?: getString(R.string.sound_choose)
        binding.toolbar.setNavigationOnClickListener { finish() }
        binding.toolbar.inflateMenu(R.menu.sound_picker)
        binding.toolbar.setOnMenuItemClickListener { item -> if (item.itemId == R.id.action_done) { done(); true } else false }
        page = Page(binding.content)
        if (savedInstanceState != null && savedInstanceState.getBoolean(STATE_SET)) {
            chosen = savedInstanceState.getString(STATE_CHOSEN)?.let { Uri.parse(it) }; chosenSet = true
        }
        if (!chosenSet) { chosen = ChatAlerts.soundOf(this, slot); chosenSet = true }
        build()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putBoolean(STATE_SET, chosenSet)
        outState.putString(STATE_CHOSEN, chosen?.toString())
    }

    override fun onPause() {
        super.onPause()
        stop()
    }

    private fun build() {
        page.clear()
        radios.clear()
        page.button(getString(R.string.sound_add_from_phone), R.drawable.ic_add, tonal = true) {
            pickFile.launch(arrayOf("audio/*", "application/ogg"))
        }
        page.note(getString(R.string.sound_picker_help))
        radio(getString(R.string.sound_none), null)
        page.heading(getString(R.string.sound_section_app))
        ChatAlerts.Type.entries.forEach { radio(getString(it.soundName), ChatAlerts.soundUri(this, it.sound)) }
        val added = SoundLibrary.added(this)
        if (added.isNotEmpty()) {
            page.heading(getString(R.string.sound_section_added))
            added.forEach { s -> radio(s.name, s.uri, removable = true) }
        }
        val phone = phoneSounds(this).filter { p -> added.none { it.uri == p.second } }
        if (phone.isNotEmpty()) {
            page.heading(getString(R.string.sound_section_phone))
            phone.forEach { (name, uri) -> radio(name, uri) }
        }
        page.button(getString(R.string.done), R.drawable.ic_check) { done() }
    }

    /** One sound: chosen and played when tapped; an added one can be removed (TalkBack actions, or a long press). */
    private fun radio(name: String, uri: Uri?, removable: Boolean = false) {
        val density = resources.displayMetrics.density
        val button = MaterialRadioButton(this).apply {
            text = name
            isChecked = uri == chosen
            minHeight = (56 * density).toInt()
            setPadding((12 * density).toInt(), 0, (16 * density).toInt(), 0)
            setTextAppearance(com.google.android.material.R.style.TextAppearance_Material3_BodyLarge)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
                .apply { marginStart = (8 * density).toInt() }
            setOnClickListener { select(uri) }
            A11y.setClickLabel(this, getString(R.string.sound_play_choose))
            if (removable) {
                A11y.setActions(this, mutableListOf(), listOf(getString(R.string.sound_remove) to { remove(name, uri!!) }))
                setOnLongClickListener { remove(name, uri!!); true }
            }
        }
        radios.add(uri to button)
        page.addView(button)
    }

    private fun select(uri: Uri?) {
        chosen = uri
        radios.forEach { (u, b) -> b.isChecked = u == uri }
        if (uri == null) stop() else play(uri)
    }

    private fun play(uri: Uri) {
        stop()
        playing = runCatching {
            RingtoneManager.getRingtone(this, uri)?.apply {
                audioAttributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
                play()
            }
        }.getOrNull()
    }

    private fun stop() {
        runCatching { playing?.stop() }
        playing = null
    }

    private fun remove(name: String, uri: Uri) {
        com.google.android.material.dialog.MaterialAlertDialogBuilder(this)
            .setTitle(getString(R.string.sound_remove_ask, name))
            .setMessage(R.string.sound_remove_note)
            .setPositiveButton(R.string.sound_remove) { _, _ ->
                stop()
                if (SoundLibrary.remove(this, uri)) {
                    if (chosen == uri) chosen = ChatAlerts.soundOf(this, slot).takeIf { it != uri }
                    build()
                    binding.root.announceForAccessibility(getString(R.string.sound_removed, name))
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    /** Kept only now: the chosen sound becomes the slot's, and the page closes saying so. */
    private fun done() {
        stop()
        if (chosen != ChatAlerts.soundOf(this, slot)) ChatAlerts.setSound(this, slot, chosen)
        setResult(Activity.RESULT_OK)
        Toast.makeText(this, getString(R.string.sound_saved, ChatAlerts.soundName(this, slot)), Toast.LENGTH_SHORT).show()
        finish()
    }

    companion object {
        private const val EXTRA_SLOT = "slot"
        private const val EXTRA_TITLE = "title"
        private const val STATE_SET = "set"
        private const val STATE_CHOSEN = "chosen"

        fun intent(context: Context, slot: String, title: String): Intent =
            Intent(context, SoundPickerActivity::class.java).putExtra(EXTRA_SLOT, slot).putExtra(EXTRA_TITLE, title)

        /** The phone's own notification sounds, by name. */
        fun phoneSounds(context: Context): List<Pair<String, Uri>> = runCatching {
            val manager = RingtoneManager(context).apply { setType(RingtoneManager.TYPE_NOTIFICATION) }
            // The ringtone manager keeps its cursor: read, not closed here.
            val c = manager.cursor
            buildList {
                while (c.moveToNext()) add(c.getString(RingtoneManager.TITLE_COLUMN_INDEX) to manager.getRingtoneUri(c.position))
            }
        }.getOrDefault(emptyList()).distinctBy { it.second }
    }
}
