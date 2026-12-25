package com.naanumv.sms.ui

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.telecom.TelecomManager
import android.telephony.TelephonyManager
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import com.naanumv.sms.data.Sims

/**
 * Calls a person straight away, from the SIM saved for them when the phone allows it.
 * Asks once for permission to make calls; without it, the phone's dialer opens with the number.
 * Create it in onCreate, as it registers for the permission result.
 */
class Caller(private val activity: AppCompatActivity) {
    private var waiting: String? = null
    private val permission = activity.registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val number = waiting ?: return@registerForActivityResult
        waiting = null
        if (granted) callNow(number) else MessageActions.dial(activity, number)
    }

    fun call(number: String) {
        if (ContextCompat.checkSelfPermission(activity, Manifest.permission.CALL_PHONE) == PackageManager.PERMISSION_GRANTED) {
            callNow(number)
        } else {
            waiting = number
            permission.launch(Manifest.permission.CALL_PHONE)
        }
    }

    @SuppressLint("MissingPermission")
    private fun callNow(number: String) {
        val intent = Intent(Intent.ACTION_CALL, Uri.fromParts("tel", number, null))
        Sims.savedFor(activity, number)?.let { sim -> accountFor(sim.subId)?.let { intent.putExtra(TelecomManager.EXTRA_PHONE_ACCOUNT_HANDLE, it) } }
        try {
            activity.startActivity(intent)
        } catch (e: Exception) {
            MessageActions.dial(activity, number)
        }
    }

    /** The phone's calling account for a SIM (Android 11 and later can tell which is which). */
    @SuppressLint("MissingPermission")
    private fun accountFor(subId: Int): android.telecom.PhoneAccountHandle? {
        if (Build.VERSION.SDK_INT < 30) return null
        if (ContextCompat.checkSelfPermission(activity, Manifest.permission.READ_PHONE_STATE) != PackageManager.PERMISSION_GRANTED) return null
        return try {
            val telecom = activity.getSystemService(TelecomManager::class.java) ?: return null
            val telephony = activity.getSystemService(TelephonyManager::class.java) ?: return null
            telecom.callCapablePhoneAccounts.firstOrNull { telephony.getSubscriptionId(it) == subId }
        } catch (e: Exception) {
            null
        }
    }
}
