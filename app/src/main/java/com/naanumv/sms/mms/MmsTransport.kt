package com.naanumv.sms.mms

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.content.FileProvider
import com.naanumv.sms.data.Sims
import com.naanumv.sms.data.SmsRepository
import com.naanumv.sms.send.SentMessage
import com.naanumv.sms.ui.DefaultSms
import java.io.File
import java.util.concurrent.atomic.AtomicInteger

/**
 * Sends and downloads MMS through the phone's own MMS service. MMS needs mobile data
 * and the network's MMS settings; only messages with pictures, voice or files use it.
 */
object MmsTransport {
    const val ACTION_SENT = "com.naanumv.sms.MMS_SENT"
    const val ACTION_DOWNLOADED = "com.naanumv.sms.MMS_DOWNLOADED"
    const val EXTRA_FILE = "file"
    const val EXTRA_URI = "uri"
    const val EXTRA_LOCATION = "location"
    const val EXTRA_FROM = "from"
    const val EXTRA_SUB = "sub"

    /** Packages that read and write the message files for the phone. */
    private val phonePackages = listOf("com.android.phone", "com.android.mms.service")
    private val requestCodes = AtomicInteger((System.currentTimeMillis() and 0xFFFFF).toInt() + 500_000)

    private fun folder(context: Context): File = File(context.cacheDir, "mms").apply { mkdirs() }

    private fun shareFile(context: Context, file: File, write: Boolean): Uri {
        val uri = FileProvider.getUriForFile(context, context.packageName + ".files", file)
        val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or (if (write) Intent.FLAG_GRANT_WRITE_URI_PERMISSION else 0)
        phonePackages.forEach {
            try {
                context.grantUriPermission(it, uri, flags)
            } catch (e: Exception) {
                // That package isn't on this phone.
            }
        }
        return uri
    }

    private fun mutable(): Int = PendingIntent.FLAG_UPDATE_CURRENT or
        (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)

    /**
     * Sends one MMS to [recipients] (one person, or a group conversation) with [text] and
     * [attachments], from SIM [subId]. Runs on a background thread.
     */
    fun send(context: Context, recipients: List<String>, text: String, attachments: List<MmsPart>, sim: Int): SentMessage? {
        val app = context.applicationContext
        val subId = Sims.forMms(app, recipients, sim)
        val parts = ArrayList(attachments)
        if (text.isNotBlank()) parts.add(MmsPart("text/plain", "text_0.txt", text.toByteArray(Charsets.UTF_8)))
        val pdu = Pdu.sendRequest(recipients, parts, "T" + System.currentTimeMillis().toString(16))

        val saved = if (DefaultSms.isDefault(app)) {
            val thread = if (recipients.size == 1) SmsRepository.threadIdFor(app, recipients[0])
            else SmsRepository.threadIdFor(app, recipients.toSet())
            MmsStore.insert(
                app, MmsStore.BOX_OUTBOX, thread, recipients.map { it to MmsStore.ADDR_TO },
                parts, System.currentTimeMillis(), subId, read = true,
            )
        } else null

        val file = File(folder(app), "send_${System.nanoTime()}.pdu")
        file.writeBytes(pdu)
        val intent = Intent(app, MmsReceiver::class.java)
            .setAction(ACTION_SENT)
            .putExtra(EXTRA_FILE, file.absolutePath)
            .putExtra(EXTRA_URI, saved?.toString())
            .putExtra(EXTRA_FROM, recipients.joinToString(", "))
        val sent = PendingIntent.getBroadcast(app, requestCodes.incrementAndGet(), intent, mutable())
        val manager = Sims.smsManager(app, subId)
        try {
            manager ?: throw IllegalStateException("No SMS service")
            manager.sendMultimediaMessage(app, shareFile(app, file, write = false), null, null, sent)
        } catch (e: Exception) {
            saved?.let { MmsStore.setBox(app, it, MmsStore.BOX_FAILED) }
            file.delete()
        }
        return SentMessage(recipients.joinToString(","), saved, subId)
    }

    /** Asks the phone to download an MMS the network said is waiting at [location]. */
    fun download(context: Context, location: String, from: String?, subId: Int) {
        val app = context.applicationContext
        val file = File(folder(app), "recv_${System.nanoTime()}.pdu")
        file.createNewFile()
        val intent = Intent(app, MmsReceiver::class.java)
            .setAction(ACTION_DOWNLOADED)
            .putExtra(EXTRA_FILE, file.absolutePath)
            .putExtra(EXTRA_LOCATION, location)
            .putExtra(EXTRA_FROM, from)
            .putExtra(EXTRA_SUB, subId)
        val done = PendingIntent.getBroadcast(app, requestCodes.incrementAndGet(), intent, mutable())
        try {
            val manager = Sims.smsManager(app, subId) ?: throw IllegalStateException("No SMS service")
            manager.downloadMultimediaMessage(app, location, shareFile(app, file, write = true), null, done)
        } catch (e: Exception) {
            file.delete()
            com.naanumv.sms.notify.Notifier.showMmsDownloadFailed(app, from, location, subId, -1)
        }
    }
}
