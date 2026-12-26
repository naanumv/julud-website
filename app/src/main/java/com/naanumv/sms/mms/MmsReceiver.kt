package com.naanumv.sms.mms

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import androidx.core.content.ContextCompat
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.telephony.SubscriptionManager
import com.naanumv.sms.data.Sims
import com.naanumv.sms.data.SmsRepository
import com.naanumv.sms.notify.Notifier
import com.naanumv.sms.ui.ConversationActivity
import com.naanumv.sms.util.Feedback
import java.io.File

/** Hears from the phone when an MMS was sent or downloaded, and saves or reports the result. */
class MmsReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val result = resultCode
        val pending = goAsync()
        Thread {
            try {
                when (intent.action) {
                    MmsTransport.ACTION_SENT -> onSent(context, intent, result)
                    MmsTransport.ACTION_DOWNLOADED -> onDownloaded(context, intent, result)
                }
            } finally {
                pending.finish()
            }
        }.start()
    }

    private fun onSent(context: Context, intent: Intent, result: Int) {
        intent.getStringExtra(MmsTransport.EXTRA_FILE)?.let { File(it).delete() }
        val uri = intent.getStringExtra(MmsTransport.EXTRA_URI)?.let(Uri::parse)
        if (result == Activity.RESULT_OK) {
            uri?.let { MmsStore.setBox(context, it, MmsStore.BOX_SENT) }
            Feedback.vibrate(context, Feedback.Kind.SENT)
        } else {
            uri?.let { MmsStore.setBox(context, it, MmsStore.BOX_FAILED) }
            Feedback.vibrate(context, Feedback.Kind.FAILED)
            Notifier.showMmsFailed(context, intent.getStringExtra(MmsTransport.EXTRA_FROM).orEmpty(), result)
        }
    }

    private fun onDownloaded(context: Context, intent: Intent, result: Int) {
        val file = intent.getStringExtra(MmsTransport.EXTRA_FILE)?.let { File(it) }
        val from = intent.getStringExtra(MmsTransport.EXTRA_FROM)
        val location = intent.getStringExtra(MmsTransport.EXTRA_LOCATION).orEmpty()
        val subId = intent.getIntExtra(MmsTransport.EXTRA_SUB, Sims.NONE)
        val bytes = file?.takeIf { it.exists() }?.readBytes()
        file?.delete()
        if (result != Activity.RESULT_OK || bytes == null || bytes.isEmpty()) {
            Notifier.showMmsDownloadFailed(context, from, location, subId, result)
            return
        }
        val parsed = try {
            Pdu.parse(bytes)
        } catch (e: Exception) {
            Notifier.showMmsDownloadFailed(context, from, location, subId, result)
            return
        }
        val sender = parsed.from ?: from.orEmpty()
        val mine = ownNumbers(context)
        // Everyone in the conversation except this phone: the sender, plus others in a group message.
        val others = (parsed.to + parsed.cc).filter { a -> mine.none { same(it, a) } && !same(a, sender) }
        val people = (listOf(sender) + if (parsed.to.size + parsed.cc.size > 1) others else emptyList()).filter { it.isNotBlank() }
        val thread = if (people.size == 1) SmsRepository.threadIdFor(context, people[0])
        else SmsRepository.threadIdFor(context, people.toSet())
        val addresses = listOf(sender to MmsStore.ADDR_FROM) +
            parsed.to.map { it to MmsStore.ADDR_TO } + parsed.cc.map { it to MmsStore.ADDR_CC }
        MmsStore.insert(
            context, MmsStore.BOX_INBOX, thread, addresses, parsed.parts,
            if (parsed.dateSeconds > 0) parsed.dateSeconds * 1000 else System.currentTimeMillis(), subId, read = false,
        )
        if (ConversationActivity.visibleThreadId == thread) {
            Feedback.vibrate(context, Feedback.Kind.RECEIVED)
            com.naanumv.sms.util.InAppSounds.arrivedInOpenChat(context, people.toList())
        } else {
            Notifier.showIncoming(context, thread, announce = true)
        }
    }

    private fun same(a: String, b: String): Boolean {
        val x = a.filter { it.isDigit() }
        val y = b.filter { it.isDigit() }
        return if (x.length >= 7 && y.length >= 7) x.takeLast(7) == y.takeLast(7) else a == b
    }

    /** This phone's own numbers, where the SIM shares them. */
    @Suppress("DEPRECATION")
    private fun ownNumbers(context: Context): List<String> = if (
        ContextCompat.checkSelfPermission(context, Manifest.permission.READ_PHONE_STATE) != PackageManager.PERMISSION_GRANTED
    ) emptyList() else try {
        context.getSystemService(SubscriptionManager::class.java)
            ?.activeSubscriptionInfoList.orEmpty()
            .mapNotNull { it.number?.takeIf { n -> n.isNotBlank() } }
    } catch (e: Exception) {
        emptyList()
    }
}
