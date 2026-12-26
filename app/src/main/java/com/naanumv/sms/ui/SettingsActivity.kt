package com.naanumv.sms.ui

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.text.InputType
import androidx.activity.result.contract.ActivityResultContracts
import androidx.preference.EditTextPreference
import androidx.preference.ListPreference
import androidx.preference.Preference
import androidx.preference.PreferenceFragmentCompat
import com.naanumv.sms.R
import com.naanumv.sms.data.Sims
import com.naanumv.sms.data.Spam
import com.naanumv.sms.databinding.ActivitySettingsBinding
import com.naanumv.sms.notify.ReadAloud
import com.naanumv.sms.util.Prefs

/**
 * Settings, in sections: the first screen lists Sending and SIMs, Notifications, Reading aloud
 * and Text and display; each opens its own screen, so no screen is long.
 */
class SettingsActivity : BaseActivity() {
    enum class Section(val xml: Int, val title: Int) {
        MAIN(R.xml.preferences, R.string.settings),
        SENDING(R.xml.prefs_sending, R.string.page_sending),
        READING(R.xml.prefs_reading, R.string.page_reading),
        DISPLAY(R.xml.prefs_display, R.string.page_display),
        SPAM(R.xml.prefs_spam, R.string.page_spam),
        UPDATES(R.xml.prefs_updates, R.string.updates),
    }

    companion object {
        private const val EXTRA_SECTION = "section"

        fun intent(context: Context, section: Section = Section.MAIN): Intent =
            Intent(context, SettingsActivity::class.java).putExtra(EXTRA_SECTION, section.name)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val binding = ActivitySettingsBinding.inflate(layoutInflater)
        setContentView(binding.root)
        val section = Section.entries.firstOrNull { it.name == intent.getStringExtra(EXTRA_SECTION) } ?: Section.MAIN
        binding.toolbar.setTitle(section.title)
        title = getString(section.title)
        binding.toolbar.setNavigationOnClickListener { finish() }
        if (savedInstanceState == null) {
            supportFragmentManager.beginTransaction()
                .replace(R.id.settings_container, SettingsFragment().apply { arguments = Bundle().apply { putString(EXTRA_SECTION, section.name) } })
                .commit()
        }
    }

    class SettingsFragment : PreferenceFragmentCompat() {
        private val roleLauncher =
            registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { updateDefault() }

        override fun onCreatePreferences(savedInstanceState: Bundle?, rootKey: String?) {
            val section = Section.entries.firstOrNull { it.name == arguments?.getString(EXTRA_SECTION) } ?: Section.MAIN
            setPreferencesFromResource(section.xml, rootKey)
            val ctx = requireContext()

            // First screen: each row opens its section.
            mapOf(
                "page_sending" to Section.SENDING,
                "page_reading" to Section.READING,
                "page_display" to Section.DISPLAY,
                "page_spam" to Section.SPAM,
                "page_updates" to Section.UPDATES,
            ).forEach { (key, target) ->
                findPreference<Preference>(key)?.setOnPreferenceClickListener {
                    startActivity(intent(ctx, target))
                    true
                }
            }
            findPreference<Preference>("update_version")?.summary = com.naanumv.sms.update.Updates.installedName(ctx)
            findPreference<Preference>("update_check_now")?.setOnPreferenceClickListener {
                startActivity(Intent(ctx, UpdateActivity::class.java))
                true
            }
            findPreference<Preference>(Prefs.KEY_AUTO_UPDATE)?.setOnPreferenceChangeListener { _, _ ->
                // Applied after the switch saves its new value.
                view?.post { com.naanumv.sms.update.UpdateJob.schedule(ctx) }
                true
            }
            findPreference<Preference>("spam_list")?.setOnPreferenceClickListener {
                startActivity(Intent(ctx, SpamListActivity::class.java))
                true
            }
            findPreference<Preference>("page_about")?.setOnPreferenceClickListener {
                startActivity(Intent(ctx, AboutActivity::class.java))
                true
            }
            findPreference<Preference>("page_notifications")?.setOnPreferenceClickListener {
                startActivity(Intent(ctx, NotificationSettingsActivity::class.java))
                true
            }
            findPreference<Preference>("default_app")?.setOnPreferenceClickListener {
                if (!DefaultSms.isDefault(ctx)) roleLauncher.launch(DefaultSms.requestIntent(ctx))
                true
            }

            findPreference<ListPreference>(Prefs.KEY_DEFAULT_SIM)?.let { pref ->
                val sims = Sims.active(ctx)
                val names: List<CharSequence> = listOf(getString(R.string.sim_phone_default)) + sims.map { it.label(ctx) }
                val values: List<CharSequence> = listOf(Prefs.SIM_PHONE_DEFAULT) + sims.map { it.subId.toString() }
                pref.entries = names.toTypedArray()
                pref.entryValues = values.toTypedArray()
                if (pref.value == null || pref.findIndexOfValue(pref.value) < 0) pref.value = Prefs.SIM_PHONE_DEFAULT
                pref.isEnabled = sims.size > 1
            }
            findPreference<EditTextPreference>(Prefs.KEY_QUICK_REPLIES)?.let { pref ->
                if (pref.text == null) pref.text = getString(R.string.default_quick_replies)
                pref.setOnBindEditTextListener {
                    it.inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or
                        InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
                    it.minLines = 4
                    it.isSingleLine = false
                }
            }
            findPreference<Preference>(Prefs.KEY_HIGH_CONTRAST)?.setOnPreferenceChangeListener { _, _ ->
                // Redraw this screen in the new theme; the others follow when they come back.
                activity?.recreate()
                true
            }
            findPreference<Preference>("read_aloud_try")?.setOnPreferenceClickListener {
                ReadAloud.announce(ctx, getString(R.string.read_aloud_sample_sender), getString(R.string.read_aloud_sample_text), force = true)
                true
            }
        }

        override fun onResume() {
            super.onResume()
            updateDefault()
            findPreference<Preference>("spam_list")?.summary = Spam.all(requireContext()).size.let {
                if (it == 0) getString(R.string.spam_list_empty_short) else resources.getQuantityString(R.plurals.spam_list_count, it, it)
            }
        }

        private fun updateDefault() {
            findPreference<Preference>("default_app")?.setSummary(
                if (DefaultSms.isDefault(requireContext())) R.string.default_yes else R.string.default_no
            )
        }
    }
}
