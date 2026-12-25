package com.naanumv.sms

import com.naanumv.sms.mms.MmsPart
import com.naanumv.sms.mms.Pdu
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PduTest {
    @Test
    fun sendRequestReadsBack() {
        val picture = ByteArray(5000) { (it % 251).toByte() }
        val text = "Salaam! ސަލާމް" // English and Dhivehi
        val parts = listOf(
            MmsPart("image/jpeg", "photo.jpg", picture),
            MmsPart("text/plain", "text_0.txt", text.toByteArray(Charsets.UTF_8)),
        )
        val bytes = Pdu.sendRequest(listOf("+9607771234", "9609991234"), parts, "T123")
        val parsed = Pdu.parse(bytes)

        assertEquals(0x80, parsed.messageType) // m-send-req
        assertEquals("T123", parsed.transactionId)
        assertEquals(listOf("+9607771234", "9609991234"), parsed.to)
        assertEquals(3, parsed.parts.size) // SMIL layout + picture + text
        assertEquals("application/smil", parsed.parts[0].contentType)
        assertEquals("image/jpeg", parsed.parts[1].contentType)
        assertEquals("photo.jpg", parsed.parts[1].name)
        assertArrayEquals(picture, parsed.parts[1].data)
        assertEquals("text/plain", parsed.parts[2].contentType)
        assertEquals(text, parsed.parts[2].text)
        assertTrue(parsed.parts[0].text.contains("photo.jpg"))
    }

    @Test
    fun notificationGivesDownloadAddress() {
        // m-notification-ind as a network sends it: type, transaction id, version, from, size, expiry, location.
        val out = java.io.ByteArrayOutputStream()
        fun b(vararg v: Int) = v.forEach { out.write(it) }
        fun text(s: String) { out.write(s.toByteArray()); out.write(0) }
        b(0x8C, 0x82)
        b(0x98); text("abc123")
        b(0x8D, 0x92)
        val from = "+9607771234/TYPE=PLMN".toByteArray()
        b(0x89, from.size + 2, 0x80); out.write(from); out.write(0)
        b(0x8A, 0x80)
        b(0x8E, 0x02, 0x10, 0x00) // size 4096
        b(0x88, 0x05, 0x81, 0x03, 0x02, 0xA3, 0x00) // expiry, relative
        b(0x83); text("http://mms.example.mv/m/abc123")
        val parsed = Pdu.parse(out.toByteArray())

        assertEquals(0x82, parsed.messageType)
        assertEquals("abc123", parsed.transactionId)
        assertEquals("+9607771234", parsed.from)
        assertEquals("http://mms.example.mv/m/abc123", parsed.contentLocation)
    }

    @Test
    fun largeMessageUsesLongLengths() {
        val big = ByteArray(200_000) { 7 }
        val bytes = Pdu.sendRequest(listOf("7771234"), listOf(MmsPart("audio/amr", "voice.amr", big)), "T9")
        val parsed = Pdu.parse(bytes)
        assertEquals(2, parsed.parts.size)
        assertEquals("audio/amr", parsed.parts[1].contentType)
        assertEquals(big.size, parsed.parts[1].data.size)
    }
}
