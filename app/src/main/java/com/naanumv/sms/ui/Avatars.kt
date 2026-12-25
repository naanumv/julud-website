package com.naanumv.sms.ui

import android.content.res.ColorStateList
import android.net.Uri
import android.view.View
import android.widget.TextView
import androidx.core.content.ContextCompat
import com.google.android.material.imageview.ShapeableImageView
import com.naanumv.sms.R

/** Round contact picture, or a coloured circle with the first letter of the name. */
object Avatars {
    private val colors = intArrayOf(
        R.color.avatar_1, R.color.avatar_2, R.color.avatar_3, R.color.avatar_4,
        R.color.avatar_5, R.color.avatar_6, R.color.avatar_7, R.color.avatar_8,
    )

    fun bind(initial: TextView, photo: ShapeableImageView, name: String, key: String, photoUri: String?) {
        if (photoUri != null) {
            photo.setImageURI(Uri.parse(photoUri))
            photo.visibility = View.VISIBLE
            initial.visibility = View.INVISIBLE
            return
        }
        photo.setImageDrawable(null)
        photo.visibility = View.GONE
        initial.visibility = View.VISIBLE
        val first = name.trim().firstOrNull()
        initial.text = when {
            first == null || first == '+' || first.isDigit() -> "#"
            else -> first.uppercaseChar().toString()
        }
        val color = colors[(key.hashCode() and 0x7fffffff) % colors.size]
        initial.backgroundTintList = ColorStateList.valueOf(ContextCompat.getColor(initial.context, color))
    }
}
