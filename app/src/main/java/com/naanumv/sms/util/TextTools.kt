package com.naanumv.sms.util

import android.util.Patterns

/** Finds things in a message that the person may want to act on. */
object TextTools {
    // 4 to 8 digits on their own; a full stop after the code is fine, but not a decimal like 12.50.
    private val codePattern = Regex("(?<!\\d)(?<!\\d[.,])\\d{4,8}(?!\\d)(?![.,]\\d)")
    private val codeWords = Regex("(?i)code|otp|pin|password|verification|verify|kod|ކޯޑ")

    /** A one-time code such as 482913, when the message reads like a verification message. */
    fun oneTimeCode(text: String): String? {
        if (!codeWords.containsMatchIn(text)) return null
        return codePattern.find(text)?.value
    }

    fun links(text: String): List<String> {
        val m = Patterns.WEB_URL.matcher(text)
        val list = ArrayList<String>()
        while (m.find()) list.add(m.group())
        return list.distinct().take(3)
    }

    /** "example.com" from "https://www.example.com/page", for the Open link button. */
    fun linkHost(link: String): String {
        val withScheme = if (link.contains("://")) link else "https://$link"
        val host = android.net.Uri.parse(withScheme).host ?: return link
        return host.removePrefix("www.")
    }

    fun phoneNumbers(text: String): List<String> {
        val m = Patterns.PHONE.matcher(text)
        val list = ArrayList<String>()
        while (m.find()) {
            val n = m.group()
            if (n.count { it.isDigit() } >= 7) list.add(n.trim())
        }
        return list.distinct().take(3)
    }

    /** Banks, services and bulk senders: a name ("Dhiraagu") or a short code (5555, 123, 929). */
    fun isBusinessSender(address: String): Boolean {
        if (isNamedSender(address)) return true
        val digits = address.count { it.isDigit() }
        return digits in 1..6 && address.all { it.isDigit() }
    }

    /** True for a sender you can't reply to, such as a bank or service name ("Dhiraagu"). */
    fun isNamedSender(address: String): Boolean =
        address.isNotBlank() && address.none { it.isDigit() }

    /** Start of each place [query] appears in [text], ignoring case. */
    fun matches(text: String, query: String): List<Int> {
        if (query.isEmpty()) return emptyList()
        val list = ArrayList<Int>()
        var i = text.indexOf(query, ignoreCase = true)
        while (i >= 0) {
            list.add(i)
            i = text.indexOf(query, i + query.length, ignoreCase = true)
        }
        return list
    }
}
