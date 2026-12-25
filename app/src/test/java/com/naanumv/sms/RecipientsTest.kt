package com.naanumv.sms

import com.naanumv.sms.util.Recipients
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test

/** One person is one person, however the number is written, so their saved SIM and sound follow them. */
class RecipientsTest {
    @Test
    fun sameNumberWrittenDifferently() {
        assertEquals(Recipients.key("7771234"), Recipients.key("+960 777-1234"))
        assertEquals(Recipients.key("7771234"), Recipients.key("(960) 7771234"))
    }

    @Test
    fun differentNumbersStayApart() {
        assertNotEquals(Recipients.key("7771234"), Recipients.key("7771235"))
    }

    @Test
    fun senderNamesIgnoreCase() {
        assertEquals("bml", Recipients.key("BML"))
        assertEquals(Recipients.key("Dhiraagu"), Recipients.key("DHIRAAGU "))
    }

    @Test
    fun shortCodesKeepAllDigits() {
        assertEquals("1414", Recipients.key("1414"))
    }
}
