package com.naanumv.sms.util

import android.net.Uri

/** Reads numbers and text from sms:, smsto:, mms: and mmsto: addresses, e.g. "smsto:7771234,9601234?body=Hi". */
object Recipients {
    fun fromUri(uri: Uri): List<String> {
        val part = uri.schemeSpecificPart ?: return emptyList()
        return part.substringBefore('?')
            .split(',', ';')
            .map { Uri.decode(it).trim() }
            .filter { it.isNotEmpty() }
    }

    fun bodyFromUri(uri: Uri): String? {
        val query = uri.schemeSpecificPart?.substringAfter('?', "") ?: return null
        return query.split('&')
            .firstOrNull { it.startsWith("body=") }
            ?.let { Uri.decode(it.removePrefix("body=")) }
    }

    /** True when the text can be dialled as a phone number. */
    fun looksLikeNumber(text: String): Boolean {
        val t = text.trim()
        return t.isNotEmpty() && t.count { it.isDigit() } >= 3 && t.all { it.isDigit() || it in "+-() ." }
    }
}
