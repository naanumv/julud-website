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
