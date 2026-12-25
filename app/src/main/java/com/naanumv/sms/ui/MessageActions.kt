package com.naanumv.sms.ui

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import com.naanumv.sms.R

/** Copy, share, forward and open, used by chats, groups and notifications. */
object MessageActions {
    fun copy(context: Context, text: String, confirmation: String) {
        context.getSystemService(ClipboardManager::class.java)
            ?.setPrimaryClip(ClipData.newPlainText(context.getString(R.string.app_name), text))
        Toast.makeText(context, confirmation, Toast.LENGTH_SHORT).show()
    }

    /**
     * Copies a one-time code. With TalkBack on, the confirmation spells the digits ("4 8 2 9 1 3")
     * so they are not read as one big number.
     */
    fun copyCode(context: Context, code: String) {
        val talkBack = context.getSystemService(android.view.accessibility.AccessibilityManager::class.java)
            ?.isTouchExplorationEnabled == true
        val said = if (talkBack) code.toCharArray().joinToString(" ") else code
        copy(context, code, context.getString(R.string.code_copied, said))
    }

    fun share(context: Context, text: String) {
        val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
        context.startActivity(Intent.createChooser(send, context.getString(R.string.share)))
    }

    fun forward(context: Context, text: String) {
        context.startActivity(Intent(context, ComposeActivity::class.java).putExtra(Intent.EXTRA_TEXT, text))
    }

    fun openLink(context: Context, link: String) {
        val uri = Uri.parse(if (link.contains("://")) link else "https://$link")
        open(context, Intent(Intent.ACTION_VIEW, uri))
    }

    fun dial(context: Context, number: String) {
        open(context, Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", number, null)))
    }

    private fun open(context: Context, intent: Intent) {
        try {
            context.startActivity(intent)
        } catch (e: ActivityNotFoundException) {
            Toast.makeText(context, R.string.no_app_for_this, Toast.LENGTH_SHORT).show()
        }
    }
}
