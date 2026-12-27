package com.naanumv.sms.notify

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.provider.OpenableColumns
import androidx.core.content.FileProvider
import java.io.File

/**
 * The sounds MV SMS offers: its own (Coral and Nightfall), put in the phone's Notifications sounds so other apps list
 * them too (Android 10 and later), and sounds the person adds from any folder of the phone or its memory card (owner,
 * 2026-12-27: "add from the device"). An added sound is copied in, so it keeps working if the file is moved: into the
 * phone's Notifications/MV SMS folder on Android 10 and later, into the app's own files before that.
 */
object SoundLibrary {
    private const val FOLDER = "Notifications/MV SMS/"
    private const val PREFS = "sounds"
    private const val KEY_VERSION = "added_version"
    private const val VERSION = 1

    fun addOnce(context: Context) {
        if (Build.VERSION.SDK_INT < 29) return
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (prefs.getInt(KEY_VERSION, 0) >= VERSION) return
        Thread {
            val ok = ChatAlerts.Type.entries.all { add(context, it.sound, context.getString(it.soundName)) }
            if (ok) prefs.edit().putInt(KEY_VERSION, VERSION).apply()
        }.start()
    }

    private fun add(context: Context, raw: Int, title: String): Boolean {
        if (Build.VERSION.SDK_INT < 29) return false
        val resolver = context.contentResolver
        val collection = MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        val fileName = "MV SMS $title.ogg"
        return try {
            // Already there from an earlier start: nothing to do.
            resolver.query(
                collection, arrayOf(MediaStore.Audio.Media._ID),
                "${MediaStore.Audio.Media.DISPLAY_NAME}=? AND ${MediaStore.Audio.Media.RELATIVE_PATH}=?",
                arrayOf(fileName, FOLDER), null,
            )?.use { if (it.moveToFirst()) return true }
            val values = ContentValues().apply {
                put(MediaStore.Audio.Media.DISPLAY_NAME, fileName)
                put(MediaStore.Audio.Media.TITLE, title)
                put(MediaStore.Audio.Media.MIME_TYPE, "audio/ogg")
                put(MediaStore.Audio.Media.RELATIVE_PATH, FOLDER)
                put(MediaStore.Audio.Media.IS_NOTIFICATION, 1)
                put(MediaStore.Audio.Media.IS_PENDING, 1)
            }
            val uri = resolver.insert(collection, values) ?: return false
            resolver.openOutputStream(uri)?.use { out ->
                context.resources.openRawResource(raw).use { it.copyTo(out) }
            } ?: return false
            resolver.update(uri, ContentValues().apply { put(MediaStore.Audio.Media.IS_PENDING, 0) }, null, null)
            true
        } catch (e: Exception) {
            false
        }
    }

    /** A sound added from the phone: its name as shown, and where it is kept. */
    data class Added(val name: String, val uri: Uri)

    /** The longest sound file taken in (a notification sound is seconds long; this leaves room for songs' clips). */
    private const val MOST_BYTES = 10L * 1024 * 1024
    private const val OWN_FILES = "sounds"

    private fun ownDir(context: Context) = File(context.filesDir, OWN_FILES).apply { mkdirs() }

    private fun isOurs(name: String) = name.startsWith("MV SMS ")

    /** The sounds added from the phone, by name. */
    fun added(context: Context): List<Added> = try {
        if (Build.VERSION.SDK_INT >= 29) {
            val collection = MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
            context.contentResolver.query(collection, arrayOf(MediaStore.Audio.Media._ID, MediaStore.Audio.Media.TITLE, MediaStore.Audio.Media.DISPLAY_NAME),
                "${MediaStore.Audio.Media.RELATIVE_PATH}=?", arrayOf(FOLDER), "${MediaStore.Audio.Media.TITLE} COLLATE NOCASE")?.use { c ->
                buildList {
                    while (c.moveToNext()) {
                        if (isOurs(c.getString(2).orEmpty())) continue
                        add(Added(c.getString(1) ?: c.getString(2).orEmpty(), android.content.ContentUris.withAppendedId(collection, c.getLong(0))))
                    }
                }
            }.orEmpty()
        } else {
            ownDir(context).listFiles().orEmpty().sortedBy { it.name.lowercase() }
                .map { Added(it.nameWithoutExtension, FileProvider.getUriForFile(context, context.packageName + ".files", it)) }
        }
    } catch (e: Exception) {
        emptyList()
    }

    /** The name of a sound added from the phone, or null when it is not one. */
    fun nameOf(context: Context, uri: Uri): String? = added(context).firstOrNull { it.uri == uri }?.name

    /**
     * Copies a sound chosen from any folder ([source], from the phone's file picker) in, and returns it; null when it
     * cannot be read, is not a sound, or is too long.
     */
    fun add(context: Context, source: Uri): Added? = try {
        val resolver = context.contentResolver
        val type = resolver.getType(source).orEmpty()
        var display = "Sound"
        var size = -1L
        resolver.query(source, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
            if (c.moveToFirst()) { display = c.getString(0) ?: display; if (!c.isNull(1)) size = c.getLong(1) }
        }
        if (!type.startsWith("audio/") && type != "application/ogg") null
        else if (size > MOST_BYTES) null
        else {
            val title = display.substringBeforeLast('.').ifBlank { display }
            if (Build.VERSION.SDK_INT >= 29) {
                val collection = MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                val values = ContentValues().apply {
                    put(MediaStore.Audio.Media.DISPLAY_NAME, display)
                    put(MediaStore.Audio.Media.TITLE, title)
                    put(MediaStore.Audio.Media.MIME_TYPE, type)
                    put(MediaStore.Audio.Media.RELATIVE_PATH, FOLDER)
                    put(MediaStore.Audio.Media.IS_NOTIFICATION, 1)
                    put(MediaStore.Audio.Media.IS_PENDING, 1)
                }
                val uri = resolver.insert(collection, values)
                if (uri == null) null else {
                    val copied = resolver.openOutputStream(uri)?.use { out -> resolver.openInputStream(source)?.use { it.copyTo(out) } }
                    if (copied == null) { resolver.delete(uri, null, null); null }
                    else {
                        resolver.update(uri, ContentValues().apply { put(MediaStore.Audio.Media.IS_PENDING, 0) }, null, null)
                        Added(title, uri)
                    }
                }
            } else {
                val file = File(ownDir(context), display.replace(Regex("[\\\\/:*?\"<>|]"), " "))
                val copied = resolver.openInputStream(source)?.use { input -> file.outputStream().use { input.copyTo(it) } }
                if (copied == null) null else Added(title, FileProvider.getUriForFile(context, context.packageName + ".files", file))
            }
        }
    } catch (e: Exception) {
        null
    }

    /** Takes an added sound away (a chat or kind using it then plays no sound until another is chosen). */
    fun remove(context: Context, uri: Uri): Boolean = try {
        if (Build.VERSION.SDK_INT >= 29) context.contentResolver.delete(uri, null, null) > 0
        else ownDir(context).listFiles().orEmpty().firstOrNull { FileProvider.getUriForFile(context, context.packageName + ".files", it) == uri }?.delete() == true
    } catch (e: Exception) {
        false
    }

    /**
     * Before Android 10 an added sound is the app's own file: the phone's notification player is let read it each
     * time it may be played (the permission does not outlive a restart). Nothing to do for other sounds.
     */
    fun letPhonePlay(context: Context, sound: Uri?) {
        if (sound == null || sound.authority != context.packageName + ".files") return
        runCatching { context.grantUriPermission("com.android.systemui", sound, Intent.FLAG_GRANT_READ_URI_PERMISSION) }
    }
}
