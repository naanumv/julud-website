package com.naanumv.sms.ui

import android.animation.ValueAnimator
import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity
import com.naanumv.sms.R
import com.naanumv.sms.util.Prefs

/** Every screen: picks the normal or high-contrast theme, and knows if animations are turned off. */
abstract class BaseActivity : AppCompatActivity() {
    private var highContrast = false

    override fun onCreate(savedInstanceState: Bundle?) {
        highContrast = Prefs.highContrast(this)
        setTheme(if (highContrast) R.style.Theme_MVSms_HighContrast else R.style.Theme_MVSms)
        super.onCreate(savedInstanceState)
    }

    override fun onResume() {
        super.onResume()
        // The setting was changed on another screen: redraw in the new theme.
        if (highContrast != Prefs.highContrast(this)) recreate()
    }

    /** False when the person turned off animations (Accessibility > Remove animations). */
    protected val animationsOn: Boolean
        get() = ValueAnimator.areAnimatorsEnabled()
}
