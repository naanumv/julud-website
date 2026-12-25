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

    /** For a send to several people: each person gets it from their own saved SIM. */
    const val EACH_PERSON = -2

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

    /** The SIM saved for this person, if that SIM is still in the phone. */
    fun savedFor(context: Context, address: String, sims: List<Sim> = active(context)): Sim? {
        val saved = Prefs.personSim(context, address)
        return sims.firstOrNull { it.subId == saved }
    }

    /** The SIM for one person: their saved one, else the app's default, else the phone's. */
    fun forPerson(context: Context, address: String, sims: List<Sim> = active(context)): Int =
        savedFor(context, address, sims)?.subId ?: defaultSim(context, sims)

    /** The SIM to start with: one person's own, or [EACH_PERSON] for several people on a two-SIM phone. */
    fun forPeople(context: Context, addresses: List<String>, sims: List<Sim> = active(context)): Int = when {
        addresses.size == 1 -> forPerson(context, addresses[0], sims)
        addresses.size > 1 && sims.size > 1 -> EACH_PERSON
        else -> defaultSim(context, sims)
    }

    /** The real SIM for [address] when [subId] may be [EACH_PERSON]. */
    fun resolve(context: Context, address: String, subId: Int, sims: List<Sim> = active(context)): Int =
        if (subId == EACH_PERSON) forPerson(context, address, sims) else subId

    /**
     * One MMS goes from one SIM. With [EACH_PERSON] it uses the SIM saved for everyone in it,
     * else the default.
     */
    fun forMms(context: Context, addresses: List<String>, subId: Int): Int {
        if (subId != EACH_PERSON) return subId
        val sims = active(context)
        val each = addresses.map { forPerson(context, it, sims) }.distinct()
        return each.singleOrNull() ?: defaultSim(context, sims)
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
