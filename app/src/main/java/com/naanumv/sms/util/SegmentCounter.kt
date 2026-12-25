package com.naanumv.sms.util

import android.telephony.SmsMessage

/**
 * How a text will be split into SMS parts. English (GSM-7) fits 160 characters in one SMS
 * and 153 per part when joined; Dhivehi, emoji and other Unicode fit 70, then 67 per part.
 */
object SegmentCounter {
    data class Info(val parts: Int, val remaining: Int, val unicode: Boolean)

    fun count(text: CharSequence): Info {
        if (text.isEmpty()) return Info(0, 160, false)
        val r = SmsMessage.calculateLength(text, false)
        return Info(parts = r[0], remaining = r[2], unicode = r[3] != SmsMessage.ENCODING_7BIT)
    }
}
