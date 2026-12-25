package com.naanumv.sms.ui

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import android.view.animation.DecelerateInterpolator
import android.view.animation.OvershootInterpolator
import android.widget.ImageView
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.core.view.ViewCompat
import com.naanumv.sms.R
import com.naanumv.sms.databinding.ActivityWelcomeBinding
import com.naanumv.sms.util.Prefs

/**
 * The first thing a new person sees: the MV SMS logo, three highlights and Get started.
 * Shown once. The logo grows in and the highlights glide up one by one, unless the phone's
 * Remove animations setting is on, when everything is simply there. TalkBack starts on the title.
 */
class WelcomeActivity : BaseActivity() {
    private lateinit var binding: ActivityWelcomeBinding

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityWelcomeBinding.inflate(layoutInflater)
        setContentView(binding.root)
        title = getString(R.string.welcome_title)
        ViewCompat.setAccessibilityHeading(binding.title, true)

        val highlights = listOf(
            Triple(R.drawable.ic_send, R.string.welcome_h1_title, R.string.welcome_h1_text),
            Triple(R.drawable.ic_person, R.string.welcome_h2_title, R.string.welcome_h2_text),
            Triple(R.drawable.ic_bolt, R.string.welcome_h3_title, R.string.welcome_h3_text),
        )
        val cards = highlights.map { (icon, head, text) ->
            LayoutInflater.from(this).inflate(R.layout.item_welcome_highlight, binding.highlights, false).also { card ->
                card.findViewById<ImageView>(R.id.highlight_icon).setImageResource(icon)
                card.findViewById<TextView>(R.id.highlight_title).setText(head)
                card.findViewById<TextView>(R.id.highlight_text).setText(text)
                // One sentence for TalkBack: "Long messages, sent right. Your full message goes as SMS..."
                card.contentDescription = getString(head) + ". " + getString(text)
                binding.highlights.addView(card)
            }
        }

        binding.getStarted.setOnClickListener { done() }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() = done()
        })

        if (savedInstanceState == null && animationsOn) animateIn(cards)
        binding.title.post { binding.title.performAccessibilityAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS, null) }
    }

    private fun animateIn(cards: List<View>) {
        val rise = 32 * resources.displayMetrics.density
        binding.logo.apply {
            scaleX = 0.6f; scaleY = 0.6f; alpha = 0f
            animate().scaleX(1f).scaleY(1f).alpha(1f).setDuration(520).setInterpolator(OvershootInterpolator(1.4f)).start()
        }
        listOf(binding.title, binding.subtitle).forEachIndexed { i, v ->
            v.alpha = 0f; v.translationY = rise / 2
            v.animate().alpha(1f).translationY(0f).setStartDelay(220L + i * 90L).setDuration(380)
                .setInterpolator(DecelerateInterpolator()).start()
        }
        (cards + binding.by + binding.getStarted).forEachIndexed { i, v ->
            v.alpha = 0f; v.translationY = rise
            v.animate().alpha(1f).translationY(0f).setStartDelay(480L + i * 140L).setDuration(420)
                .setInterpolator(DecelerateInterpolator(1.6f)).start()
        }
    }

    private fun done() {
        Prefs.setWelcomeSeen(this)
        finish()
    }
}
