package com.naanumv.sms.ui

import android.text.format.DateFormat
import androidx.appcompat.app.AppCompatActivity
import com.google.android.material.datepicker.CalendarConstraints
import com.google.android.material.datepicker.DateValidatorPointForward
import com.google.android.material.datepicker.MaterialDatePicker
import com.google.android.material.timepicker.MaterialTimePicker
import com.google.android.material.timepicker.TimeFormat
import com.naanumv.sms.R
import java.util.Calendar
import java.util.TimeZone

/**
 * Picks the day, then the time, for a scheduled message. The time is typed in boxes (hour and minute),
 * which TalkBack reads and edits easily; a time that has already passed is asked for again.
 */
object SchedulePicker {
    fun pick(activity: AppCompatActivity, initial: Long?, onPicked: (Long) -> Unit) {
        val start = Calendar.getInstance().apply {
            timeInMillis = initial ?: (System.currentTimeMillis() + 60 * 60 * 1000L)
        }
        // The day picker works in UTC midnight; convert the local day both ways.
        val utc = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
            clear()
            set(start.get(Calendar.YEAR), start.get(Calendar.MONTH), start.get(Calendar.DAY_OF_MONTH))
        }
        val today = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
            val now = Calendar.getInstance()
            clear()
            set(now.get(Calendar.YEAR), now.get(Calendar.MONTH), now.get(Calendar.DAY_OF_MONTH))
        }
        val day = MaterialDatePicker.Builder.datePicker()
            .setTitleText(R.string.schedule_pick_day)
            .setSelection(utc.timeInMillis)
            .setCalendarConstraints(
                CalendarConstraints.Builder().setValidator(DateValidatorPointForward.from(today.timeInMillis)).build()
            )
            .build()
        day.addOnPositiveButtonClickListener { picked ->
            val chosen = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply { timeInMillis = picked }
            pickTime(activity, chosen, start.get(Calendar.HOUR_OF_DAY), start.get(Calendar.MINUTE), onPicked)
        }
        day.show(activity.supportFragmentManager, "schedule_day")
    }

    private fun pickTime(activity: AppCompatActivity, day: Calendar, hour: Int, minute: Int, onPicked: (Long) -> Unit) {
        val time = MaterialTimePicker.Builder()
            .setTitleText(R.string.schedule_pick_time)
            .setTimeFormat(if (DateFormat.is24HourFormat(activity)) TimeFormat.CLOCK_24H else TimeFormat.CLOCK_12H)
            .setInputMode(MaterialTimePicker.INPUT_MODE_KEYBOARD)
            .setHour(hour)
            .setMinute(minute)
            .build()
        time.addOnPositiveButtonClickListener {
            val at = Calendar.getInstance().apply {
                clear()
                set(day.get(Calendar.YEAR), day.get(Calendar.MONTH), day.get(Calendar.DAY_OF_MONTH), time.hour, time.minute, 0)
            }.timeInMillis
            if (at <= System.currentTimeMillis()) {
                activity.window.decorView.announceForAccessibility(activity.getString(R.string.schedule_time_passed))
                android.widget.Toast.makeText(activity, R.string.schedule_time_passed, android.widget.Toast.LENGTH_LONG).show()
                pickTime(activity, day, time.hour, time.minute, onPicked)
            } else {
                onPicked(at)
            }
        }
        time.show(activity.supportFragmentManager, "schedule_time")
    }
}
