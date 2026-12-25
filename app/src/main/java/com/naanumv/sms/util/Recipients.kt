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

    /**
     * The same person however the number is written: "+960 777-1234" and "7771234" give "7771234".
     * Named senders like "BML" give their lower-case name.
     */
    fun key(address: String): String {
        val digits = address.filter { it.isDigit() }
        val isNumber = digits.isNotEmpty() && address.none { it.isLetter() }
        return if (isNumber) digits.takeLast(7) else address.trim().lowercase()
    }

    /** One key for a whole chat: the same people give the same key in any order. */
    fun groupKey(addresses: List<String>): String = addresses.map { key(it) }.distinct().sorted().joinToString(",")

    /** True when the text can be dialled as a phone number. */
    fun looksLikeNumber(text: String): Boolean {
        val t = text.trim()
        return t.isNotEmpty() && t.count { it.isDigit() } >= 3 && t.all { it.isDigit() || it in "+-() ." }
    }
}
