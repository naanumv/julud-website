package com.naanumv.sms

import com.naanumv.sms.util.Format
import org.junit.Assert.assertEquals
import org.junit.Test

class ScheduleTimeTest {
    @Test
    fun splitsTimeLeftIntoDaysHoursMinutesSeconds() {
        val ms = ((2 * 86400) + 3600 + 5 * 60 + 3) * 1000L
        assertEquals(listOf(2L, 1L, 5L, 3L), Format.splitDuration(ms))
    }

    @Test
    fun roundsUpPartSecondsAndNeverGoesBelowZero() {
        assertEquals(listOf(0L, 0L, 0L, 1L), Format.splitDuration(1))
        assertEquals(listOf(0L, 0L, 0L, 0L), Format.splitDuration(-5000))
        assertEquals(listOf(0L, 0L, 1L, 0L), Format.splitDuration(60_000))
    }
}
