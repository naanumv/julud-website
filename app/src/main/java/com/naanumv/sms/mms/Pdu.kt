package com.naanumv.sms.mms

import java.io.ByteArrayOutputStream

/** One piece of an MMS: a picture, video, voice message, file, its text, or the SMIL layout. */
class MmsPart(val contentType: String, val name: String, val data: ByteArray) {
    val isText: Boolean get() = contentType.startsWith("text/plain")
    val isSmil: Boolean get() = contentType == "application/smil"
    val text: String get() = String(data, Charsets.UTF_8)
}

/**
 * Writes and reads MMS messages in the binary form phone networks use (OMA MMS 1.2 over WSP).
 * Only what sending, notifications and downloads need is covered.
 */
object Pdu {
    private const val TYPE_RELATED = "application/vnd.wap.multipart.related"

    /** Well-known content types (WSP table), by their short code. */
    private val wellKnownTypes = mapOf(
        0x00 to "*/*", 0x01 to "text/*", 0x02 to "text/html", 0x03 to "text/plain",
        0x06 to "text/x-vCalendar", 0x07 to "text/x-vCard", 0x08 to "text/vnd.wap.wml",
        0x1C to "image/*", 0x1D to "image/gif", 0x1E to "image/jpeg", 0x1F to "image/tiff",
        0x20 to "image/png", 0x21 to "image/vnd.wap.wbmp", 0x22 to "application/vnd.wap.multipart.*",
        0x23 to "application/vnd.wap.multipart.mixed", 0x26 to "application/vnd.wap.multipart.alternative",
        0x33 to TYPE_RELATED,
    )

    // ---- Writing ----

    private class Out {
        val stream = ByteArrayOutputStream()
        val size: Int get() = stream.size()
        fun byte(v: Int) = stream.write(v and 0xFF)
        fun bytes(a: ByteArray) = stream.write(a)
        fun uintvar(value: Long) {
            val groups = ArrayList<Int>()
            var v = value
            groups.add((v and 0x7F).toInt())
            v = v shr 7
            while (v > 0) {
                groups.add(((v and 0x7F) or 0x80).toInt())
                v = v shr 7
            }
            for (i in groups.indices.reversed()) byte(groups[i])
        }
        fun valueLength(n: Int) = if (n <= 30) byte(n) else { byte(31); uintvar(n.toLong()) }
        fun text(s: String) {
            val b = s.toByteArray(Charsets.UTF_8)
            if (b.isNotEmpty() && (b[0].toInt() and 0xFF) >= 0x80) byte(0x7F)
            bytes(b)
            byte(0)
        }
        fun shortInt(v: Int) = byte(v or 0x80)
        fun longInt(value: Long) {
            val b = ArrayList<Int>()
            var v = value
            do {
                b.add((v and 0xFF).toInt())
                v = v shr 8
            } while (v > 0)
            byte(b.size)
            for (i in b.indices.reversed()) byte(b[i])
        }
        fun lengthPrefixed(block: Out) {
            valueLength(block.size)
            bytes(block.stream.toByteArray())
        }
        fun toByteArray(): ByteArray = stream.toByteArray()
    }

    /** An M-Send.req: the message, its recipients, and its parts (a SMIL layout is added first). */
    fun sendRequest(recipients: List<String>, parts: List<MmsPart>, transactionId: String): ByteArray {
        val all = listOf(MmsPart("application/smil", "smil.xml", smil(parts).toByteArray())) + parts
        val o = Out()
        o.byte(0x8C); o.byte(0x80) // Message type: m-send-req
        o.byte(0x98); o.text(transactionId)
        o.byte(0x8D); o.shortInt(0x12) // MMS version 1.2
        o.byte(0x85); o.longInt(System.currentTimeMillis() / 1000) // Date
        o.byte(0x89); o.valueLength(1); o.byte(0x81) // From: filled in by the network
        recipients.forEach { o.byte(0x97); o.text(toAddress(it)) }
        o.byte(0x8A); o.byte(0x80) // Message class: personal
        o.byte(0x86); o.byte(0x81) // Delivery report: no
        o.byte(0x90); o.byte(0x81) // Read report: no
        // Content type, which must be the last header: multipart/related, starting at the SMIL.
        val ct = Out()
        ct.shortInt(0x33)
        ct.byte(0x8A); ct.text("<smil>") // Start
        ct.byte(0x89); ct.text("application/smil") // Type
        o.byte(0x84); o.lengthPrefixed(ct)
        // Body
        o.uintvar(all.size.toLong())
        all.forEachIndexed { i, part ->
            val headers = Out()
            val type = Out()
            if (part.contentType == "text/plain") type.shortInt(0x03) else type.text(part.contentType)
            if (part.isText || part.isSmil) { type.byte(0x81); type.shortInt(0x6A) } // charset UTF-8
            type.byte(0x85); type.text(part.name) // Name
            headers.lengthPrefixed(type)
            headers.byte(0xC0); headers.byte(0x22) // Content-ID, as a quoted string
            headers.bytes((if (i == 0) "<smil>" else "<${part.name}>").toByteArray(Charsets.US_ASCII)); headers.byte(0)
            headers.byte(0x8E); headers.text(part.name) // Content-Location
            o.uintvar(headers.size.toLong())
            o.uintvar(part.data.size.toLong())
            o.bytes(headers.toByteArray())
            o.bytes(part.data)
        }
        return o.toByteArray()
    }

    private fun toAddress(number: String): String {
        val clean = number.filter { it.isDigit() || it == '+' }
        return if (clean.isNotEmpty()) "$clean/TYPE=PLMN" else number
    }

    private fun smil(parts: List<MmsPart>): String {
        val items = parts.joinToString("") { p ->
            when {
                p.contentType.startsWith("image/") -> "<img src=\"${p.name}\" region=\"Image\"/>"
                p.contentType.startsWith("video/") -> "<video src=\"${p.name}\" region=\"Image\"/>"
                p.contentType.startsWith("audio/") -> "<audio src=\"${p.name}\"/>"
                p.isText -> "<text src=\"${p.name}\" region=\"Text\"/>"
                else -> "<ref src=\"${p.name}\"/>"
            }
        }
        return "<smil><head><layout><root-layout/>" +
            "<region id=\"Image\" top=\"0\" left=\"0\" height=\"80%\" width=\"100%\" fit=\"meet\"/>" +
            "<region id=\"Text\" top=\"80%\" left=\"0\" height=\"20%\" width=\"100%\" fit=\"scroll\"/>" +
            "</layout></head><body><par dur=\"5000ms\">$items</par></body></smil>"
    }

    // ---- Reading ----

    /** What a parsed MMS holds. For a notification, [contentLocation] is where to download it. */
    class Parsed(
        val messageType: Int,
        val transactionId: String?,
        val contentLocation: String?,
        val from: String?,
        val to: List<String>,
        val cc: List<String>,
        val dateSeconds: Long,
        val subject: String?,
        val parts: List<MmsPart>,
    )

    private class In(val b: ByteArray, var p: Int = 0) {
        val more: Boolean get() = p < b.size
        fun peek(): Int = b[p].toInt() and 0xFF
        fun u8(): Int = b[p++].toInt() and 0xFF
        fun uintvar(): Long {
            var v = 0L
            while (true) {
                val x = u8()
                v = (v shl 7) or (x and 0x7F).toLong()
                if (x and 0x80 == 0) return v
            }
        }
        fun valueLength(): Int {
            val f = u8()
            return if (f <= 30) f else uintvar().toInt()
        }
        fun cString(): String {
            val start = p
            while (p < b.size && b[p] != 0.toByte()) p++
            val s = String(b, start, p - start, Charsets.UTF_8)
            if (p < b.size) p++
            return s
        }
        fun text(): String {
            if (more && (peek() == 0x7F || peek() == 0x22)) p++
            return cString()
        }
        fun longInt(): Long {
            val len = u8()
            var v = 0L
            repeat(len) { v = (v shl 8) or u8().toLong() }
            return v
        }
        fun integer(): Long = if (peek() >= 0x80) (u8() and 0x7F).toLong() else longInt()
        fun skipValue() {
            val f = peek()
            when {
                f <= 30 -> p += 1 + f
                f == 31 -> { p++; val n = uintvar().toInt(); p += n }
                f < 0x80 -> text()
                else -> p++
            }
        }
        /** Text that may say its character set first (Encoded-string-value). */
        fun encodedString(): String {
            if (peek() > 31) return text()
            val len = valueLength()
            val end = p + len
            val charset = integer().toInt()
            if (more && peek() == 0x7F) p++
            var stop = end
            while (stop > p && b[stop - 1] == 0.toByte()) stop--
            val s = String(b, p, maxOf(0, stop - p), charsetFor(charset))
            p = end
            return s
        }
    }

    private fun charsetFor(code: Int) = when (code) {
        1000 -> Charsets.UTF_16
        1013 -> Charsets.UTF_16BE
        4 -> Charsets.ISO_8859_1
        else -> Charsets.UTF_8
    }

    private fun cleanAddress(a: String): String = a.substringBefore("/TYPE=")

    fun parse(bytes: ByteArray): Parsed {
        val r = In(bytes)
        var type = 0
        var tx: String? = null
        var location: String? = null
        var from: String? = null
        val to = ArrayList<String>()
        val cc = ArrayList<String>()
        var date = 0L
        var subject: String? = null
        var bodyType: String? = null
        while (r.more) {
            val h = r.u8()
            if (h < 0x80) { // A header with a text name: skip it and its value.
                r.p--
                r.text()
                r.skipValue()
                continue
            }
            when (h) {
                0x8C -> type = r.u8()
                0x98 -> tx = r.text()
                0x83 -> location = r.text()
                0x89 -> {
                    val len = r.valueLength()
                    val end = r.p + len
                    if (len > 0 && r.peek() == 0x80) { r.p++; from = cleanAddress(r.encodedString()) }
                    r.p = end
                }
                0x97 -> to.add(cleanAddress(r.encodedString()))
                0x82 -> cc.add(cleanAddress(r.encodedString()))
                0x85 -> date = r.longInt()
                0x96 -> subject = r.encodedString()
                0x84 -> { bodyType = contentType(r).first; break }
                else -> r.skipValue()
            }
        }
        val type0 = bodyType
        val parts = when {
            type0 == null -> emptyList()
            type0.startsWith("application/vnd.wap.multipart") -> body(r)
            r.more -> listOf(MmsPart(type0, "part", bytes.copyOfRange(r.p, bytes.size)))
            else -> emptyList()
        }
        return Parsed(type, tx, location, from, to, cc, date, subject, parts)
    }

    /** Reads a Content-type value; returns the type and the Name parameter, if any. */
    private fun contentType(r: In): Pair<String, String?> {
        val f = r.peek()
        if (f >= 0x80) return (wellKnownTypes[r.u8() and 0x7F] ?: "application/octet-stream") to null
        if (f > 31) return r.text() to null
        val len = r.valueLength()
        val end = r.p + len
        val media = if (r.peek() >= 0x80) wellKnownTypes[r.u8() and 0x7F] ?: "application/octet-stream" else r.text()
        var name: String? = null
        while (r.p < end) {
            val param = r.peek()
            if (param >= 0x80) {
                r.p++
                when (param and 0x7F) {
                    0x05, 0x06, 0x17, 0x18 -> name = r.text()
                    else -> r.skipValue()
                }
            } else {
                r.text()
                r.skipValue()
            }
        }
        r.p = end
        return media to name
    }

    private fun body(r: In): List<MmsPart> {
        val list = ArrayList<MmsPart>()
        val count = r.uintvar().toInt()
        repeat(count) { index ->
            val headerLength = r.uintvar().toInt()
            val dataLength = r.uintvar().toInt()
            val headerStart = r.p
            val (type, typeName) = contentType(r)
            var name = typeName
            while (r.p < headerStart + headerLength) {
                val h = r.peek()
                if (h == 0x8E) { r.p++; val loc = r.text(); if (name == null) name = loc }
                else if (h >= 0x80) { r.p++; r.skipValue() }
                else { r.text(); r.skipValue() }
            }
            r.p = headerStart + headerLength
            val end = minOf(r.b.size, r.p + dataLength)
            list.add(MmsPart(type, name ?: "part$index", r.b.copyOfRange(r.p, end)))
            r.p = end
        }
        return list
    }
}
