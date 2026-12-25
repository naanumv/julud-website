package com.naanumv.sms.ui

import android.content.Intent
import android.os.Bundle
import android.provider.Settings
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.preference.ListPreference
import androidx.preference.Preference
import androidx.preference.PreferenceFragmentCompat
import com.naanumv.sms.R
import com.naanumv.sms.data.Sims
import com.naanumv.sms.databinding.ActivitySettingsBinding
import com.naanumv.sms.util.Prefs

class SettingsActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val binding = ActivitySettingsBinding.inflate(layoutInflater)
        setContentView(binding.root)
        binding.toolbar.setNavigationOnClickListener { finish() }
        if (savedInstanceState == null) {
            supportFragmentManager.beginTransaction()
                .replace(R.id.settings_container, SettingsFragment())
                .commit()
        }
    }

    class SettingsFragment : PreferenceFragmentCompat() {
        private val roleLauncher =
            registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { updateDefault() }

        override fun onCreatePreferences(savedInstanceState: Bundle?, rootKey: String?) {
            setPreferencesFromResource(R.xml.preferences, rootKey)
            val ctx = requireContext()

            findPreference<ListPreference>(Prefs.KEY_DEFAULT_SIM)?.let { pref ->
                val sims = Sims.active(ctx)
                val names: List<CharSequence> = listOf(getString(R.string.sim_phone_default)) + sims.map { it.label(ctx) }
                val values: List<CharSequence> = listOf(Prefs.SIM_PHONE_DEFAULT) + sims.map { it.subId.toString() }
                pref.entries = names.toTypedArray()
                pref.entryValues = values.toTypedArray()
                if (pref.value == null || pref.findIndexOfValue(pref.value) < 0) pref.value = Prefs.SIM_PHONE_DEFAULT
                pref.isEnabled = sims.size > 1
            }
            findPreference<Preference>("default_app")?.setOnPreferenceClickListener {
                if (!DefaultSms.isDefault(ctx)) roleLauncher.launch(DefaultSms.requestIntent(ctx))
                true
            }
            findPreference<Preference>("notifications")?.setOnPreferenceClickListener {
                startActivity(
                    Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
                )
                true
            }
        }

        override fun onResume() {
            super.onResume()
            updateDefault()
        }

        private fun updateDefault() {
            findPreference<Preference>("default_app")?.setSummary(
                if (DefaultSms.isDefault(requireContext())) R.string.default_yes else R.string.default_no
            )
        }
    }
}
