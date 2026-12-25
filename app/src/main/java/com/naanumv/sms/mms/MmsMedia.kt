package com.naanumv.sms.mms

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import android.telephony.SmsManager
import android.webkit.MimeTypeMap
import android.widget.Toast
import androidx.core.content.FileProvider
import com.naanumv.sms.R
import com.naanumv.sms.data.Sims
import java.io.ByteArrayOutputStream
import java.io.File

/** Gets pictures, videos and files ready for an MMS, and opens the ones that arrive. */
object MmsMedia {
    private const val DEFAULT_LIMIT = 300 * 1024

    /** A ready attachment, or the reason it couldn't be added (a string resource). */
    class Prepared(val part: MmsPart?, val problem: Int?)

    /** The largest MMS the network takes, from the SIM's settings (usually 300 KB to 1 MB). */
    @Suppress("DEPRECATION")
    fun maxMessageSize(context: Context, subId: Int): Int = try {
        Sims.smsManager(context, subId)?.carrierConfigValues
            ?.getInt(SmsManager.MMS_CONFIG_MAX_MESSAGE_SIZE, DEFAULT_LIMIT) ?: DEFAULT_LIMIT
    } catch (e: Exception) {
        DEFAULT_LIMIT
    }.coerceIn(100 * 1024, 1024 * 1024)

    /** Reads [uri] into an attachment. Pictures are made smaller to fit [limit]; other files must already fit. */
    fun prepare(context: Context, uri: Uri, limit: Int): Prepared {
        val resolver = context.contentResolver
        val name = displayName(context, uri)
        val type = (resolver.getType(uri) ?: MimeTypeMap.getSingleton()
            .getMimeTypeFromExtension(name.substringAfterLast('.', "").lowercase()) ?: "application/octet-stream").lowercase()
        return try {
            if (type.startsWith("image/") && type != "image/gif") {
                val jpeg = shrinkImage(context, uri, (limit * 0.9).toInt()) ?: return Prepared(null, R.string.attach_unreadable)
                Prepared(MmsPart("image/jpeg", safeName(name.substringBeforeLast('.') + ".jpg"), jpeg), null)
            } else {
                val bytes = resolver.openInputStream(uri)?.use { input ->
                    val out = ByteArrayOutputStream()
                    val buffer = ByteArray(16 * 1024)
                    while (out.size() <= limit) {
                        val n = input.read(buffer)
                        if (n < 0) break
                        out.write(buffer, 0, n)
                    }
                    out.toByteArray()
                } ?: return Prepared(null, R.string.attach_unreadable)
                if (bytes.size > limit) Prepared(null, R.string.attach_too_big)
                else Prepared(MmsPart(type, safeName(name), bytes), null)
            }
        } catch (e: Exception) {
            Prepared(null, R.string.attach_unreadable)
        }
    }

    private fun displayName(context: Context, uri: Uri): String = try {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) c.getString(0) else null
        }
    } catch (e: Exception) {
        null
    } ?: uri.lastPathSegment ?: "file"

    /** MMS file names travel inside the message layout, so keep them to plain letters and digits. */
    private fun safeName(name: String): String {
        val clean = name.replace(Regex("[^A-Za-z0-9._-]"), "_").trim('_')
        return clean.ifEmpty { "file" }.takeLast(60)
    }

    private fun shrinkImage(context: Context, uri: Uri, limit: Int): ByteArray? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        if (bounds.outWidth <= 0) return null
        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= 1600) sample *= 2
        val opts = BitmapFactory.Options().apply { inSampleSize = sample }
        var bitmap = context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) } ?: return null
        var maxSide = 1280
        while (true) {
            val scale = maxSide.toFloat() / maxOf(bitmap.width, bitmap.height)
            val sized = if (scale < 1f) {
                Bitmap.createScaledBitmap(bitmap, (bitmap.width * scale).toInt().coerceAtLeast(1), (bitmap.height * scale).toInt().coerceAtLeast(1), true)
            } else bitmap
            var quality = 85
            while (quality >= 35) {
                val out = ByteArrayOutputStream()
                sized.compress(Bitmap.CompressFormat.JPEG, quality, out)
                if (out.size() <= limit) return out.toByteArray()
                quality -= 10
            }
            if (maxSide <= 320) return null
            maxSide = (maxSide * 0.7).toInt()
            bitmap = sized
        }
    }

    /** A small copy of a received picture, for showing in the chat. */
    fun thumbnail(context: Context, part: StoredPart, maxPx: Int): Bitmap? = try {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        context.contentResolver.openInputStream(part.uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= maxPx) sample *= 2
        context.contentResolver.openInputStream(part.uri)?.use {
            BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
        }
    } catch (e: Exception) {
        null
    }

    /** Opens a received picture, video or file in another app, through a private copy. */
    fun open(context: Context, part: StoredPart) {
        try {
            val dir = File(context.cacheDir, "mms/view").apply { mkdirs() }
            val file = File(dir, safeName(part.name))
            context.contentResolver.openInputStream(part.uri)?.use { input ->
                file.outputStream().use { input.copyTo(it) }
            }
            val uri = FileProvider.getUriForFile(context, context.packageName + ".files", file)
            val intent = Intent(Intent.ACTION_VIEW).setDataAndType(uri, part.contentType)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(Intent.createChooser(intent, context.getString(R.string.open_with)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: ActivityNotFoundException) {
            Toast.makeText(context, R.string.no_app_for_this, Toast.LENGTH_SHORT).show()
        } catch (e: Exception) {
            Toast.makeText(context, R.string.attach_unreadable, Toast.LENGTH_SHORT).show()
        }
    }
}
