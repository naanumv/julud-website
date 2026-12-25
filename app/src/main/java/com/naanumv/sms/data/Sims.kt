package com.naanumv.sms.data

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.telephony.SmsManager
import android.telephony.SubscriptionManager
import androidx.core.content.ContextCompat
import com.naanumv.sms.R
import com.naanumv.sms.util.Prefs

data class Sim(val subId: Int, val slot: Int, val carrier: String) {
    /** "SIM 1" */
    fun shortLabel(context: Context): String = context.getString(R.string.sim_short, slot + 1)

    /** "SIM 1 (Dhiraagu)" */
    fun label(context: Context): String =
        if (carrier.isBlank()) shortLabel(context) else context.getString(R.string.sim_long, slot + 1, carrier)
}

/** SIM cards in the phone, and which one to send from. */
object Sims {
    const val NONE = SubscriptionManager.INVALID_SUBSCRIPTION_ID

    fun active(context: Context): List<Sim> {
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.READ_PHONE_STATE) !=
            PackageManager.PERMISSION_GRANTED
        ) return emptyList()
        val manager = context.getSystemService(SubscriptionManager::class.java) ?: return emptyList()
        return try {
            manager.activeSubscriptionInfoList.orEmpty()
                .sortedBy { it.simSlotIndex }
                .map { Sim(it.subscriptionId, it.simSlotIndex, it.carrierName?.toString().orEmpty()) }
        } catch (e: SecurityException) {
            emptyList()
        }
    }

    fun find(context: Context, subId: Int): Sim? = active(context).firstOrNull { it.subId == subId }

    /** The SIM for a conversation: the one last used there, else the app's default, else the phone's. */
    fun forThread(context: Context, threadId: Long?): Int {
        val sims = active(context)
        val ids = sims.map { it.subId }
        if (threadId != null) {
            val last = Prefs.threadSim(context, threadId)
            if (last in ids) return last
        }
        return defaultSim(context, sims)
    }

    fun defaultSim(context: Context, sims: List<Sim> = active(context)): Int {
        val ids = sims.map { it.subId }
        val chosen = Prefs.defaultSim(context)
        if (chosen in ids) return chosen
        val phoneDefault = SubscriptionManager.getDefaultSmsSubscriptionId()
        if (phoneDefault in ids) return phoneDefault
        return ids.firstOrNull() ?: NONE
    }

    /** Null on a device that can't send SMS. */
    fun smsManager(context: Context, subId: Int): SmsManager? {
        val hasSub = subId != NONE
        return if (Build.VERSION.SDK_INT >= 31) {
            val base: SmsManager = context.getSystemService(SmsManager::class.java) ?: return null
            if (hasSub) base.createForSubscriptionId(subId) else base
        } else {
            @Suppress("DEPRECATION")
            if (hasSub) SmsManager.getSmsManagerForSubscriptionId(subId) else SmsManager.getDefault()
        }
    }
}
