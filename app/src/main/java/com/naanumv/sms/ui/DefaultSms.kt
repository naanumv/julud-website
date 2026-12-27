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
    /**
     * From Android 10 the SMS app is a role, and asking the role is the reliable answer: on some phones
     * (Android 16 on a Galaxy A06) the older question answers nothing even while Settings shows MV SMS as
     * the SMS app, which kept the app asking to be set as default. The older question stays for older phones.
     */
    fun isDefault(context: Context): Boolean {
        if (Build.VERSION.SDK_INT >= 29) {
            val held = try {
                context.getSystemService(RoleManager::class.java)?.isRoleHeld(RoleManager.ROLE_SMS) == true
            } catch (e: Exception) {
                false
            }
            if (held) return true
        }
        return try {
            Telephony.Sms.getDefaultSmsPackage(context) == context.packageName
        } catch (e: Exception) {
            false
        }
    }

    fun requestIntent(context: Context): Intent =
        if (Build.VERSION.SDK_INT >= 29) {
            context.getSystemService(RoleManager::class.java).createRequestRoleIntent(RoleManager.ROLE_SMS)
        } else {
            Intent(Telephony.Sms.Intents.ACTION_CHANGE_DEFAULT)
                .putExtra(Telephony.Sms.Intents.EXTRA_PACKAGE_NAME, context.packageName)
        }

    /**
     * True when Android 13+ may hold back the SMS role because the app was installed from a file
     * ("restricted settings"). Only how it was installed is known: whether the person has already
     * allowed restricted settings cannot be read by the app (reading it was why the guide kept coming
     * back after it was allowed), so the guide is shown only after Android has actually refused.
     */
    fun mayBeRestricted(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < 33) return false
        return try {
            val source = context.packageManager.getInstallSourceInfo(context.packageName).packageSource
            source == android.content.pm.PackageInstaller.PACKAGE_SOURCE_DOWNLOADED_FILE ||
                source == android.content.pm.PackageInstaller.PACKAGE_SOURCE_LOCAL_FILE
        } catch (e: Exception) {
            false
        }
    }

    /**
     * Whether a role request ended with MV SMS as the SMS app. Android answers OK when it gave the role;
     * the default package it reports can lag behind for a moment, so either says yes.
     */
    fun granted(context: Context, resultCode: Int): Boolean =
        resultCode == android.app.Activity.RESULT_OK || isDefault(context)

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
