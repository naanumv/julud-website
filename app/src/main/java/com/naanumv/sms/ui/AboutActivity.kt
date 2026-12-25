package com.naanumv.sms.ui

import android.os.Bundle
import com.naanumv.sms.R
import com.naanumv.sms.databinding.ActivityPageBinding

/** About MNS Technologies: who makes the app and what it stands for, with the app's version. */
class AboutActivity : BaseActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val binding = ActivityPageBinding.inflate(layoutInflater)
        setContentView(binding.root)
        binding.toolbar.setTitle(R.string.about_title)
        binding.toolbar.setNavigationOnClickListener { finish() }
        val page = Page(binding.content)
        page.heading(getString(R.string.about_company), divider = false)
        listOf(R.string.about_p1, R.string.about_p2, R.string.about_p3, R.string.about_p4).forEach { page.note(getString(it)) }
        val version = try {
            packageManager.getPackageInfo(packageName, 0).versionName
        } catch (e: Exception) {
            null
        }
        page.heading(getString(R.string.about_contact))
        page.note(getString(R.string.about_contact_line, TELEGRAM))
        page.button(getString(R.string.about_open_telegram), R.drawable.ic_send) {
            MessageActions.openLink(this, "https://t.me/" + TELEGRAM.removePrefix("@"))
        }
        page.button(getString(R.string.about_copy_telegram), R.drawable.ic_copy, tonal = true) {
            MessageActions.copy(this, TELEGRAM, getString(R.string.about_telegram_copied, TELEGRAM))
        }
        page.heading(getString(R.string.app_name))
        version?.let { page.note(getString(R.string.about_version, it)) }
    }

    private companion object {
        /** MNS Technologies on Telegram. */
        const val TELEGRAM = "@Mns_technologies_bot"
    }
}
