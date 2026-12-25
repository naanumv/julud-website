package com.naanumv.sms

import com.naanumv.sms.util.TextTools
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TextToolsTest {
    @Test
    fun findsOneTimeCodes() {
        assertEquals("482913", TextTools.oneTimeCode("Your verification code is 482913. Do not share it."))
        assertEquals("5521", TextTools.oneTimeCode("OTP: 5521"))
        assertNull(TextTools.oneTimeCode("Meet at 1430 near the harbour"))
        assertNull(TextTools.oneTimeCode("Your code is 12"))
    }

    @Test
    fun findsEveryMatchIgnoringCase() {
        assertEquals(listOf(0, 10), TextTools.matches("Hello and hello", "hello"))
        assertEquals(2, TextTools.matches("Hello and hello", "HELLO").size)
        assertEquals(1, TextTools.matches("ސަލާމް ބޭބެ", "ބޭބެ").size)
        assertTrue(TextTools.matches("abc", "").isEmpty())
    }

    @Test
    fun knowsSenderNames() {
        assertTrue(TextTools.isNamedSender("Dhiraagu"))
        assertTrue(TextTools.isNamedSender("BML"))
        assertFalse(TextTools.isNamedSender("+9607771234"))
        assertFalse(TextTools.isNamedSender("1414"))
        assertFalse(TextTools.isNamedSender(""))
    }
}
