package com.naanumv.sms

import com.naanumv.sms.util.CodeButton
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CodeButtonTest {
    private val came = 1_000_000_000L
    private val minute = 60_000L

    @Test
    fun aCodeShowsItsButtonFor15Minutes() {
        assertTrue(CodeButton.shows(came, null, came + 14 * minute))
        assertFalse(CodeButton.shows(came, null, came + 15 * minute))
    }

    @Test
    fun aCopiedCodeKeepsItsButton5MinutesFromTheCopy() {
        val copied = came + 13 * minute
        assertTrue(CodeButton.shows(came, copied, came + 17 * minute))
        assertFalse(CodeButton.shows(came, copied, copied + 5 * minute))
        assertFalse(CodeButton.shows(came, came + minute, came + 7 * minute))
    }
}
