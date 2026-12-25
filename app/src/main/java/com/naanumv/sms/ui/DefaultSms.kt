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
