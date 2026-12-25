package com.naanumv.sms.notify

import android.content.ContentValues
import android.content.Context
import android.os.Build
import android.provider.MediaStore
import com.naanumv.sms.R

/**
 * Puts the MV SMS sounds (Coral and Nightfall) in the phone's Notifications sounds, so they show by
 * name in the phone's sound picker when choosing a sound for a type of chat or one person.
 * Android 10 and later only; on older phones the sounds are still the defaults, just not listed.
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
}
