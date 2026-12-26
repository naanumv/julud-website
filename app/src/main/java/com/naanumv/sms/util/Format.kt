package com.naanumv.sms.util

import android.content.Context
import android.text.format.DateUtils
import com.naanumv.sms.R
import java.util.Calendar

object Format {
    /** Time today, otherwise the date (with the year when it isn't this year). */
    fun shortTime(context: Context, millis: Long): String {
        if (DateUtils.isToday(millis)) {
            return DateUtils.formatDateTime(context, millis, DateUtils.FORMAT_SHOW_TIME)
        }
        var flags = DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_ABBREV_MONTH
        if (!sameYear(millis)) flags = flags or DateUtils.FORMAT_SHOW_YEAR
        return DateUtils.formatDateTime(context, millis, flags)
    }

    /** "Fri, Dec 27, 9:30 PM", or "Today, 9:30 PM": when a scheduled message goes. */
    fun scheduleTime(context: Context, millis: Long): String {
        val time = DateUtils.formatDateTime(context, millis, DateUtils.FORMAT_SHOW_TIME)
        if (DateUtils.isToday(millis)) return context.getString(com.naanumv.sms.R.string.today_at, time)
        var flags = DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_SHOW_WEEKDAY or DateUtils.FORMAT_ABBREV_ALL or DateUtils.FORMAT_SHOW_TIME
        if (!sameYear(millis)) flags = flags or DateUtils.FORMAT_SHOW_YEAR
        return DateUtils.formatDateTime(context, millis, flags)
    }

    /** Days, hours, minutes and seconds in [millis], rounded up to the next whole second. */
    fun splitDuration(millis: Long): List<Long> {
        var s = (millis.coerceAtLeast(0) + 999) / 1000
        val days = s / 86400; s %= 86400
        val hours = s / 3600; s %= 3600
        val minutes = s / 60; s %= 60
        return listOf(days, hours, minutes, s)
    }

    /** "2 days 1 hour 5 minutes 3 seconds": the time left, leaving out parts that are zero. */
    fun countdown(context: Context, millis: Long): String {
        val r = context.resources
        val (days, hours, minutes, s) = splitDuration(millis)
        val parts = listOfNotNull(
            days.takeIf { it > 0 }?.let { r.getQuantityString(com.naanumv.sms.R.plurals.count_days, it.toInt(), it.toInt()) },
            hours.takeIf { it > 0 }?.let { r.getQuantityString(com.naanumv.sms.R.plurals.count_hours, it.toInt(), it.toInt()) },
            minutes.takeIf { it > 0 }?.let { r.getQuantityString(com.naanumv.sms.R.plurals.count_minutes, it.toInt(), it.toInt()) },
            s.takeIf { it > 0 || (days + hours + minutes) == 0L }?.let { r.getQuantityString(com.naanumv.sms.R.plurals.count_seconds, it.toInt(), it.toInt()) },
        )
        return parts.joinToString(" ")
    }

    fun clock(context: Context, millis: Long): String =
        DateUtils.formatDateTime(context, millis, DateUtils.FORMAT_SHOW_TIME)

    fun fullTime(context: Context, millis: Long): String =
        DateUtils.formatDateTime(
            context, millis,
            DateUtils.FORMAT_SHOW_WEEKDAY or DateUtils.FORMAT_SHOW_DATE or
                DateUtils.FORMAT_SHOW_YEAR or DateUtils.FORMAT_SHOW_TIME
        )

    /** Heading above each day's messages: Today, Yesterday, or the date. */
    fun dayHeading(context: Context, millis: Long): String = when {
        DateUtils.isToday(millis) -> context.getString(R.string.today)
        DateUtils.isToday(millis + DateUtils.DAY_IN_MILLIS) -> context.getString(R.string.yesterday)
        else -> {
            var flags = DateUtils.FORMAT_SHOW_WEEKDAY or DateUtils.FORMAT_SHOW_DATE
            if (!sameYear(millis)) flags = flags or DateUtils.FORMAT_SHOW_YEAR
            DateUtils.formatDateTime(context, millis, flags)
        }
    }

    fun dayKey(millis: Long): Int {
        val c = Calendar.getInstance().apply { timeInMillis = millis }
        return c.get(Calendar.YEAR) * 1000 + c.get(Calendar.DAY_OF_YEAR)
    }

    private fun sameYear(millis: Long): Boolean {
        val then = Calendar.getInstance().apply { timeInMillis = millis }
        return then.get(Calendar.YEAR) == Calendar.getInstance().get(Calendar.YEAR)
    }
}
