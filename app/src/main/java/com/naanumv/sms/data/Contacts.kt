package com.naanumv.sms.data

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.ContactsContract
import android.provider.ContactsContract.CommonDataKinds.Phone
import android.provider.ContactsContract.PhoneLookup
import androidx.core.content.ContextCompat
import com.naanumv.sms.R
import java.util.concurrent.ConcurrentHashMap

data class ContactInfo(val name: String?, val photoUri: String?, val lookupUri: Uri?)

data class ContactSuggestion(val name: String, val number: String, val label: String, val photoUri: String?)

/** Contact names and photos for phone numbers, remembered until [clear]. */
object Contacts {
    private val cache = ConcurrentHashMap<String, ContactInfo>()
    private val none = ContactInfo(null, null, null)

    fun canRead(context: Context): Boolean =
        ContextCompat.checkSelfPermission(context, Manifest.permission.READ_CONTACTS) ==
            PackageManager.PERMISSION_GRANTED

    fun clear() = cache.clear()

    fun lookup(context: Context, address: String): ContactInfo {
        if (address.isBlank() || !canRead(context)) return none
        cache[address]?.let { return it }
        val uri = Uri.withAppendedPath(PhoneLookup.CONTENT_FILTER_URI, Uri.encode(address))
        val projection = arrayOf(
            PhoneLookup.DISPLAY_NAME, PhoneLookup.PHOTO_THUMBNAIL_URI, PhoneLookup._ID, PhoneLookup.LOOKUP_KEY
        )
        val info = try {
            context.contentResolver.query(uri, projection, null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    ContactInfo(
                        name = c.getString(0),
                        photoUri = c.getString(1),
                        lookupUri = ContactsContract.Contacts.getLookupUri(c.getLong(2), c.getString(3)),
                    )
                } else null
            }
        } catch (e: Exception) {
            null
        } ?: none
        cache[address] = info
        return info
    }

    fun displayName(context: Context, address: String): String =
        lookup(context, address).name ?: address.ifBlank { context.getString(R.string.unknown_sender) }

    /** "Aisha, Ali and 2 more" style name for a group conversation; a single name otherwise. */
    fun groupName(context: Context, addresses: List<String>): String = when (addresses.size) {
        0 -> context.getString(R.string.unknown_sender)
        1 -> displayName(context, addresses[0])
        else -> addresses.joinToString(", ") { displayName(context, it) }
    }

    fun search(context: Context, text: String, limit: Int = 30): List<ContactSuggestion> {
        if (text.isBlank() || !canRead(context)) return emptyList()
        val uri = Uri.withAppendedPath(Phone.CONTENT_FILTER_URI, Uri.encode(text.trim()))
        val projection = arrayOf(Phone.DISPLAY_NAME, Phone.NUMBER, Phone.TYPE, Phone.LABEL, Phone.PHOTO_THUMBNAIL_URI)
        val list = ArrayList<ContactSuggestion>()
        val seen = HashSet<String>()
        try {
            context.contentResolver.query(uri, projection, null, null, null)?.use { c ->
                while (c.moveToNext() && list.size < limit) {
                    val number = c.getString(1) ?: continue
                    val key = number.filter { it.isDigit() }
                    if (!seen.add(key)) continue
                    val label = Phone.getTypeLabel(context.resources, c.getInt(2), c.getString(3)).toString()
                    list.add(ContactSuggestion(c.getString(0) ?: number, number, label, c.getString(4)))
                }
            }
        } catch (e: Exception) {
            // Nothing to suggest.
        }
        return list
    }
}
