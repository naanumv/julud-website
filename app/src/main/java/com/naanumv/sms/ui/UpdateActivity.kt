package com.naanumv.sms.ui

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.widget.LinearLayout
import androidx.lifecycle.lifecycleScope
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.google.android.material.progressindicator.LinearProgressIndicator
import com.naanumv.sms.R
import com.naanumv.sms.databinding.ActivityPageBinding
import com.naanumv.sms.update.Installer
import com.naanumv.sms.update.Updates
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

/**
 * Settings > Updates > Check now, or the "Update available" notification: shows this version and
 * any newer released one with what's new, then downloads it inside the app with progress, checks it
 * is MV SMS signed with the same key, and hands it to the phone's installer. You confirm there.
 */
class UpdateActivity : BaseActivity() {
    private lateinit var binding: ActivityPageBinding
    private lateinit var page: Page
    private var release: Updates.Release? = null
    private var downloaded: File? = null
    private var waitingForPermission = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityPageBinding.inflate(layoutInflater)
        setContentView(binding.root)
        binding.toolbar.setTitle(R.string.updates)
        binding.toolbar.setNavigationOnClickListener { finish() }
        page = Page(binding.content)
        check()
    }

    override fun onResume() {
        super.onResume()
        // Back from "Install unknown apps": carry on if it was allowed.
        if (waitingForPermission) {
            waitingForPermission = false
            downloaded?.let { if (packageManager.canRequestPackageInstalls()) install(it) else showPermissionHelp(it) }
        }
    }

    private fun header() {
        page.clear()
        page.heading(getString(R.string.app_name), divider = false)
        page.note(getString(R.string.update_current, Updates.installedName(this)))
    }

    private fun check() {
        header()
        val status = page.note(getString(R.string.update_checking))
        say(getString(R.string.update_checking))
        val ctx = applicationContext
        lifecycleScope.launch {
            val result = withContext(Dispatchers.IO) { runCatching { Updates.newer(ctx) } }
            result.onFailure {
                status.text = getString(R.string.update_check_failed)
                say(status.text.toString())
                page.button(getString(R.string.try_again_short), R.drawable.ic_arrow_down, tonal = true) { check() }
            }
            result.onSuccess { found ->
                release = found
                if (found == null) {
                    status.text = getString(R.string.update_none)
                    say(status.text.toString())
                } else {
                    showRelease(found)
                }
            }
        }
    }

    private fun showRelease(r: Updates.Release) {
        header()
        page.heading(getString(R.string.update_new_version, r.versionName))
        page.note(r.notes.ifBlank { getString(R.string.update_no_notes) })
        if (r.size > 0) page.note(getString(R.string.update_size, (r.size + 524_288) / 1_048_576))
        page.button(getString(R.string.update_download), R.drawable.ic_arrow_down) { download(r) }
        say(getString(R.string.update_new_version, r.versionName))
    }

    private fun download(r: Updates.Release) {
        header()
        page.heading(getString(R.string.update_new_version, r.versionName))
        val status = page.note(getString(R.string.update_downloading, 0))
        val bar = LinearProgressIndicator(this).apply {
            isIndeterminate = false
            max = 100
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                val m = (20 * resources.displayMetrics.density).toInt()
                setMargins(m, m / 2, m, m / 2)
            }
        }
        page.addView(bar)
        say(getString(R.string.update_downloading, 0))
        val ctx = applicationContext
        lifecycleScope.launch {
            var lastSpoken = 0
            val file = withContext(Dispatchers.IO) {
                runCatching {
                    Updates.download(ctx, r) { percent ->
                        runOnUiThread {
                            if (percent >= 0) {
                                bar.setProgressCompat(percent, true)
                                status.text = getString(R.string.update_downloading, percent)
                                // Spoken every quarter, so TalkBack users hear it move without noise.
                                if (percent / 25 > lastSpoken / 25) {
                                    lastSpoken = percent
                                    say(status.text.toString())
                                }
                            }
                        }
                    }
                }
            }
            val apk = file.getOrNull()
            if (apk == null) {
                status.text = getString(R.string.update_download_failed)
                say(status.text.toString())
                page.button(getString(R.string.try_again_short), R.drawable.ic_arrow_down, tonal = true) { download(r) }
                return@launch
            }
            val ok = withContext(Dispatchers.IO) { Updates.verify(ctx, apk, r) }
            if (!ok) {
                apk.delete()
                status.text = getString(R.string.update_not_trusted)
                say(status.text.toString())
                return@launch
            }
            downloaded = apk
            status.text = getString(R.string.update_ready)
            say(status.text.toString())
            page.button(getString(R.string.update_install), R.drawable.ic_check) { install(apk) }
            install(apk)
        }
    }

    private fun install(apk: File) {
        if (!packageManager.canRequestPackageInstalls()) {
            showPermissionHelp(apk)
            return
        }
        try {
            Installer.install(this, apk)
        } catch (e: Exception) {
            say(getString(R.string.update_install_failed))
        }
    }

    /** Android asks once whether MV SMS may install its own updates; explain before sending them there. */
    private fun showPermissionHelp(apk: File) {
        downloaded = apk
        MaterialAlertDialogBuilder(this)
            .setTitle(R.string.update_permission_title)
            .setMessage(R.string.update_permission_text)
            .setPositiveButton(R.string.update_permission_open) { _, _ ->
                waitingForPermission = true
                startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")))
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun say(text: String) = binding.content.announceForAccessibility(text)
}
