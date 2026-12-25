package com.naanumv.sms.ui

import android.media.MediaPlayer
import android.media.MediaRecorder
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import com.google.android.material.button.MaterialButton
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.naanumv.sms.R
import com.naanumv.sms.mms.MmsPart
import com.naanumv.sms.util.Feedback
import java.io.File

/**
 * Records a voice message for an MMS: one large Record / Stop button, then Play to listen,
 * and Attach or Discard. Each step is spoken for TalkBack and felt as a vibration.
 */
class VoiceRecorder(private val activity: AppCompatActivity, private val onDone: (MmsPart) -> Unit) {
    companion object {
        /** About 270 KB of AMR audio, which fits most networks' MMS size. */
        private const val MAX_MILLIS = 180_000
    }

    private val handler = Handler(Looper.getMainLooper())
    private val file = File(File(activity.cacheDir, "mms").apply { mkdirs() }, "voice_${System.currentTimeMillis()}.amr")
    private var recorder: MediaRecorder? = null
    private var player: MediaPlayer? = null
    private var startedAt = 0L
    private var recordedMillis = 0L
    private var warned = false
    private lateinit var status: TextView
    private lateinit var recordButton: MaterialButton
    private lateinit var playButton: MaterialButton
    private lateinit var dialog: AlertDialog

    private val ticker = object : Runnable {
        override fun run() {
            val elapsed = System.currentTimeMillis() - startedAt
            status.text = activity.getString(R.string.voice_recording, clock(elapsed))
            if (!warned && elapsed > MAX_MILLIS - 30_000) {
                warned = true
                status.announceForAccessibility(activity.getString(R.string.voice_30_left))
            }
            handler.postDelayed(this, 1000)
        }
    }

    fun show() {
        val pad = (20 * activity.resources.displayMetrics.density).toInt()
        val layout = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad / 2, pad, 0)
        }
        status = TextView(activity).apply {
            text = activity.getString(R.string.voice_ready)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
            gravity = Gravity.CENTER
        }
        recordButton = MaterialButton(activity).apply {
            text = activity.getString(R.string.voice_start)
            minHeight = (64 * activity.resources.displayMetrics.density).toInt()
            setOnClickListener { if (recorder == null) start() else stop() }
        }
        playButton = MaterialButton(activity, null, com.google.android.material.R.attr.materialButtonOutlinedStyle).apply {
            text = activity.getString(R.string.voice_play)
            minHeight = (56 * activity.resources.displayMetrics.density).toInt()
            visibility = View.GONE
            setOnClickListener { togglePlay() }
        }
        layout.addView(status)
        layout.addView(recordButton)
        layout.addView(playButton)
        dialog = MaterialAlertDialogBuilder(activity)
            .setTitle(R.string.voice_title)
            .setView(layout)
            .setPositiveButton(R.string.voice_attach) { _, _ ->
                onDone(MmsPart("audio/amr", file.name, file.readBytes()))
            }
            .setNegativeButton(R.string.voice_discard, null)
            .setOnDismissListener { cleanUp() }
            .show()
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).isEnabled = false
    }

    private fun start() {
        val r = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(activity) else @Suppress("DEPRECATION") MediaRecorder()
        try {
            r.setAudioSource(MediaRecorder.AudioSource.MIC)
            r.setOutputFormat(MediaRecorder.OutputFormat.AMR_NB)
            r.setAudioEncoder(MediaRecorder.AudioEncoder.AMR_NB)
            r.setOutputFile(file.absolutePath)
            r.setMaxDuration(MAX_MILLIS)
            r.setOnInfoListener { _, what, _ ->
                if (what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED) stop()
            }
            r.prepare()
            r.start()
        } catch (e: Exception) {
            r.release()
            status.text = activity.getString(R.string.voice_failed)
            status.announceForAccessibility(status.text)
            return
        }
        stopPlaying()
        recorder = r
        startedAt = System.currentTimeMillis()
        warned = false
        recordButton.text = activity.getString(R.string.voice_stop)
        playButton.visibility = View.GONE
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).isEnabled = false
        Feedback.vibrate(activity, Feedback.Kind.SENT)
        recordButton.announceForAccessibility(activity.getString(R.string.voice_started))
        handler.post(ticker)
    }

    private fun stop() {
        val r = recorder ?: return
        handler.removeCallbacks(ticker)
        recorder = null
        recordedMillis = System.currentTimeMillis() - startedAt
        val ok = try {
            r.stop()
            true
        } catch (e: Exception) {
            false // Too short to save.
        }
        r.release()
        Feedback.vibrate(activity, Feedback.Kind.SENT)
        recordButton.text = activity.getString(R.string.voice_again)
        if (ok && file.length() > 0) {
            status.text = activity.getString(R.string.voice_done, clock(recordedMillis))
            playButton.visibility = View.VISIBLE
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).isEnabled = true
        } else {
            status.text = activity.getString(R.string.voice_too_short)
        }
        status.announceForAccessibility(status.text)
    }

    private fun togglePlay() {
        if (player != null) {
            stopPlaying()
            playButton.announceForAccessibility(activity.getString(R.string.voice_stopped))
            return
        }
        try {
            player = MediaPlayer().apply {
                setDataSource(file.absolutePath)
                setOnCompletionListener {
                    stopPlaying()
                    playButton.announceForAccessibility(activity.getString(R.string.voice_finished))
                }
                prepare()
                start()
            }
            playButton.text = activity.getString(R.string.voice_stop_playing)
        } catch (e: Exception) {
            stopPlaying()
        }
    }

    private fun stopPlaying() {
        player?.release()
        player = null
        if (::playButton.isInitialized) playButton.text = activity.getString(R.string.voice_play)
    }

    private fun cleanUp() {
        handler.removeCallbacks(ticker)
        recorder?.let {
            try {
                it.stop()
            } catch (e: Exception) {
                // Nothing recorded yet.
            }
            it.release()
        }
        recorder = null
        stopPlaying()
        file.delete()
    }

    private fun clock(millis: Long): String {
        val s = millis / 1000
        return "%d:%02d".format(s / 60, s % 60)
    }
}
