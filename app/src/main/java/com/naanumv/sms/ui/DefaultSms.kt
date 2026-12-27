package com.naanumv.sms.ui

import android.app.role.RoleManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Telephony
import androidx.activity.result.ActivityResultLauncher
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.naanumv.sms.R

/** Being the phone's default SMS app lets this app receive, save and delete messages. */
object DefaultSms {
    fun isDefault(context: Context): Boolean =
        Telephony.Sms.getDefaultSmsPackage(context) == context.packageName

    fun requestIntent(context: Context): Intent =
        if (Build.VERSION.SDK_INT >= 29) {
            context.getSystemService(RoleManager::class.java).createRequestRoleIntent(RoleManager.ROLE_SMS)
        } else {
            Intent(Telephony.Sms.Intents.ACTION_CHANGE_DEFAULT)
                .putExtra(Telephony.Sms.Intents.EXTRA_PACKAGE_NAME, context.packageName)
        }

    /**
     * True when Android 13+ holds back SMS settings for this app because it was installed from a
     * downloaded file ("restricted settings"), until the person allows them on App info.
     */
    fun restricted(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < 33) return false
        val downloaded = try {
            val source = context.packageManager.getInstallSourceInfo(context.packageName).packageSource
            source == android.content.pm.PackageInstaller.PACKAGE_SOURCE_DOWNLOADED_FILE ||
                source == android.content.pm.PackageInstaller.PACKAGE_SOURCE_LOCAL_FILE
        } catch (e: Exception) {
            false
        }
        if (!downloaded) return false
        // Android keeps the person's choice as an app-op; when it can't be read, go by how it was installed.
        return try {
            val ops = context.getSystemService(android.app.AppOpsManager::class.java)
            val mode = ops.unsafeCheckOpNoThrow("android:access_restricted_settings", android.os.Process.myUid(), context.packageName)
            mode != android.app.AppOpsManager.MODE_ALLOWED
        } catch (e: Exception) {
            true
        }
    }

    /** Opens this app's own App info page, where "Allow restricted settings" is. */
    fun openAppInfo(context: Context) {
        context.startActivity(
            Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.fromParts("package", context.packageName, null))
        )
    }

    /** Explains why a change needs the default role, and offers to ask for it. */
    fun explain(context: Context, launcher: ActivityResultLauncher<Intent>) {
        MaterialAlertDialogBuilder(context)
            .setTitle(R.string.need_default_title)
            .setMessage(R.string.need_default_text)
            .setPositiveButton(R.string.set_default) { _, _ -> launcher.launch(requestIntent(context)) }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }
}
