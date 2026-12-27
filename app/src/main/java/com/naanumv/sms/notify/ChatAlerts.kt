package com.naanumv.sms.notify

import android.app.NotificationChannel
import android.app.NotificationChannelGroup
import android.app.NotificationManager
import android.content.ContentResolver
import android.content.Context
import android.media.AudioAttributes
import android.net.Uri
import android.content.Intent
import android.media.RingtoneManager
import android.provider.Settings
import com.naanumv.sms.R
import com.naanumv.sms.util.Recipients
import com.naanumv.sms.util.TextTools
import org.json.JSONArray
import org.json.JSONObject

/**
 * Notification sounds, Telegram style. Every chat belongs to one type (Personal or Service
 * messages; group chats count as personal), and each type has its own Android notification channel. Its sound and
 * vibration are chosen inside the app (owner, 2026-12-27: the phone's channel page was confusing); the rest stays in
 * the phone's settings. Android keeps a channel's sound for good, so a new choice makes the slot (a type, or a chat
 * with its own sound) a new channel with the same name and settings, and the old one goes.
 * Any chat can be an exception to its type: its own sound, silent, or off. The exception list
 * here is the one record; the Notifications screen and each chat's profile both read and change it.
 */
object ChatAlerts {
    /** Each type starts with its own MV SMS sound: Coral for personal chats, Nightfall for service messages. */
    enum class Type(val channel: String, val title: Int, val sound: Int, val soundName: Int) {
        PERSONAL("personal_v2", R.string.notify_personal, R.raw.sound_coral, R.string.sound_coral),
        SERVICE("service_v2", R.string.notify_service, R.raw.sound_nightfall, R.string.sound_nightfall),
    }

    enum class Mode(val label: Int) {
        OWN_SOUND(R.string.notify_mode_own),
        SILENT(R.string.notify_mode_silent),
        OFF(R.string.notify_mode_off),
    }

    data class ChatRule(val key: String, val addresses: List<String>, val name: String, val mode: Mode) {
        val type: Type get() = typeOf(addresses)
        /** The slot of this chat's own sound (its channel is [channelOf] it). */
        val ownChannel: String get() = OWN_PREFIX + Integer.toHexString(key.hashCode())
    }

    const val CHANNEL_SILENT = "chat_silent"
    private const val OWN_PREFIX = "chat_own_"
    private const val GROUP_TYPES = "types"
    private const val GROUP_OWN = "own"
    /** Channels from earlier versions, removed when the app starts. */
    // Android keeps a channel's first sound for good, so the channels made before the MV SMS sounds are replaced.
    private val OLD_CHANNELS = listOf("messages", "chat_groups", "chat_personal", "chat_service")
    private const val FILE = "chat_alerts"
    private const val KEY_LIST = "exceptions"

    /** Service messages come from one short number or sender name; everything else, groups too, is personal. */
    fun typeOf(addresses: List<String>): Type =
        if (addresses.size == 1 && TextTools.isBusinessSender(addresses[0])) Type.SERVICE else Type.PERSONAL

    fun keyOf(addresses: List<String>): String = Recipients.groupKey(addresses)

    fun createChannels(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java)
        OLD_CHANNELS.forEach { manager.deleteNotificationChannel(it) }
        manager.createNotificationChannelGroup(NotificationChannelGroup(GROUP_TYPES, context.getString(R.string.notify_group_types)))
        manager.createNotificationChannelGroup(NotificationChannelGroup(GROUP_OWN, context.getString(R.string.notify_group_own)))
        Type.entries.forEach { type ->
            val id = channelOf(context, type.channel)
            // Made only when missing, with the sound and vibration chosen for it (its own first sound otherwise).
            if (manager.getNotificationChannel(id) == null) manager.createNotificationChannel(
                NotificationChannel(id, context.getString(type.title), NotificationManager.IMPORTANCE_HIGH).apply {
                    group = GROUP_TYPES
                    setShowBadge(true)
                    setSound(storedSound(context, type.channel) ?: soundUri(context, type.sound), notificationAudio)
                    enableVibration(slots(context).getBoolean(VIBRATE + type.channel, true))
                }
            )
        }
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_SILENT, context.getString(R.string.notify_silent_channel), NotificationManager.IMPORTANCE_LOW).apply {
                group = GROUP_TYPES
                setSound(null, null)
                enableVibration(false)
                setShowBadge(true)
            }
        )
    }

    private val notificationAudio: AudioAttributes = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_NOTIFICATION_COMMUNICATION_INSTANT)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()

    fun soundUri(context: Context, raw: Int): Uri =
        Uri.parse("${ContentResolver.SCHEME_ANDROID_RESOURCE}://${context.packageName}/$raw")

    private fun prefs(context: Context) = context.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    @Synchronized
    fun all(context: Context): List<ChatRule> {
        val array = JSONArray(prefs(context).getString(KEY_LIST, "[]"))
        return (0 until array.length()).mapNotNull { i ->
            val o = array.getJSONObject(i)
            val list = o.getJSONArray("addresses")
            val mode = Mode.entries.firstOrNull { it.name == o.optString("mode") } ?: return@mapNotNull null
            ChatRule(o.getString("key"), (0 until list.length()).map { list.getString(it) }, o.getString("name"), mode)
        }.sortedBy { it.name.lowercase() }
    }

    fun of(context: Context, type: Type): List<ChatRule> = all(context).filter { it.type == type }

    fun find(context: Context, addresses: List<String>): ChatRule? {
        val key = keyOf(addresses)
        return all(context).firstOrNull { it.key == key }
    }

    /** Adds or changes a chat's exception. Own sound gets its own channel, copied from its type's. */
    @Synchronized
    fun set(context: Context, addresses: List<String>, name: String, mode: Mode): ChatRule {
        val entry = ChatRule(keyOf(addresses), addresses, name, mode)
        write(context, all(context).filter { it.key != entry.key } + entry)
        val manager = context.getSystemService(NotificationManager::class.java)
        if (mode == Mode.OWN_SOUND) {
            if (manager.getNotificationChannel(channelOf(context, entry.ownChannel)) == null) {
                // Starts as its type sounds (or as chosen for it before), then has its own.
                val base = manager.getNotificationChannel(channelOf(context, entry.type.channel))
                manager.createNotificationChannel(
                    NotificationChannel(channelOf(context, entry.ownChannel), name, base?.importance ?: NotificationManager.IMPORTANCE_HIGH).apply {
                        group = GROUP_OWN
                        description = context.getString(R.string.notify_own_channel_description, context.getString(entry.type.title))
                        setSound(storedSound(context, entry.ownChannel) ?: base?.sound, base?.audioAttributes ?: notificationAudio)
                        enableVibration(slots(context).getBoolean(VIBRATE + entry.ownChannel, base?.shouldVibrate() ?: true))
                        base?.vibrationPattern?.let { vibrationPattern = it }
                    }
                )
            }
        } else {
            forget(context, entry.ownChannel)
        }
        return entry
    }

    /** Takes a chat off the exception list, so it follows its type again. */
    @Synchronized
    fun remove(context: Context, key: String) {
        val entry = all(context).firstOrNull { it.key == key } ?: return
        forget(context, entry.ownChannel)
        write(context, all(context).filter { it.key != key })
    }

    /** The channel for a new message in this chat, or null when its notifications are off. */
    fun channelFor(context: Context, addresses: List<String>): String? {
        val entry = find(context, addresses) ?: return channelOf(context, typeOf(addresses).channel).also { SoundLibrary.letPhonePlay(context, storedSound(context, typeOf(addresses).channel)) }
        return when (entry.mode) {
            Mode.OFF -> null
            Mode.SILENT -> CHANNEL_SILENT
            Mode.OWN_SOUND -> {
                // Made again if the phone's settings removed it.
                if (context.getSystemService(NotificationManager::class.java).getNotificationChannel(channelOf(context, entry.ownChannel)) == null) {
                    set(context, entry.addresses, entry.name, entry.mode)
                }
                SoundLibrary.letPhonePlay(context, storedSound(context, entry.ownChannel))
                channelOf(context, entry.ownChannel)
            }
        }
    }

    /** Opens the phone's own screen for a slot's channel: pop-up, lock screen and the rest. */
    fun settingsIntent(context: Context, slot: String): Intent =
        Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
            .putExtra(Settings.EXTRA_CHANNEL_ID, channelOf(context, slot))

    private const val SLOTS = "channel_slots"
    private const val ID = "id_"
    private const val SOUND = "sound_"
    private const val NO_SOUND = "none"
    private const val VIBRATE = "vibrate_"
    private fun slots(context: Context) = context.getSharedPreferences(SLOTS, Context.MODE_PRIVATE)

    /** The channel a slot is now: its first id until a sound or vibration was chosen in the app. */
    fun channelOf(context: Context, slot: String): String = slots(context).getString(ID + slot, null) ?: slot

    /** The sound chosen in the app for [slot] ([Uri.EMPTY] for none), or null when never chosen. */
    private fun storedSound(context: Context, slot: String): Uri? = slots(context).getString(SOUND + slot, null)
        ?.let { if (it == NO_SOUND) null else Uri.parse(it) }

    private fun channel(context: Context, slot: String): NotificationChannel? =
        context.getSystemService(NotificationManager::class.java).getNotificationChannel(channelOf(context, slot))

    /** The sound a slot plays now (null: none). */
    fun soundOf(context: Context, slot: String): Uri? = channel(context, slot)?.sound

    /** Whether a slot vibrates now. */
    fun vibrates(context: Context, slot: String): Boolean = channel(context, slot)?.shouldVibrate() ?: true

    /** Chooses a slot's sound ([sound] null: no sound). */
    fun setSound(context: Context, slot: String, sound: Uri?) {
        slots(context).edit().putString(SOUND + slot, sound?.toString() ?: NO_SOUND).apply()
        SoundLibrary.letPhonePlay(context, sound)
        remake(context, slot) { setSound(sound, audioAttributes ?: notificationAudio) }
    }

    /** Turns a slot's vibration on or off. */
    fun setVibrate(context: Context, slot: String, on: Boolean) {
        slots(context).edit().putBoolean(VIBRATE + slot, on).apply()
        remake(context, slot) { enableVibration(on) }
    }

    /**
     * The slot's channel made again under a new id with everything the old one had (name, group, importance, badge,
     * lights, lock screen, sound, vibration), then [change]; the old one removed. What the person set in the phone's
     * own settings for it stays.
     */
    private fun remake(context: Context, slot: String, change: NotificationChannel.() -> Unit) {
        val manager = context.getSystemService(NotificationManager::class.java)
        val oldId = channelOf(context, slot)
        val old = manager.getNotificationChannel(oldId) ?: return
        val newId = slot + "_" + java.lang.Long.toString(System.currentTimeMillis(), 36)
        manager.createNotificationChannel(NotificationChannel(newId, old.name, old.importance).apply {
            group = old.group
            description = old.description
            setShowBadge(old.canShowBadge())
            enableLights(old.shouldShowLights())
            lockscreenVisibility = old.lockscreenVisibility
            setSound(old.sound, old.audioAttributes)
            enableVibration(old.shouldVibrate())
            old.vibrationPattern?.let { vibrationPattern = it }
            change()
        })
        manager.deleteNotificationChannel(oldId)
        slots(context).edit().putString(ID + slot, newId).apply()
    }

    /** A chat's own sound taken away: its channel and what was chosen for it. */
    private fun forget(context: Context, slot: String) {
        context.getSystemService(NotificationManager::class.java).deleteNotificationChannel(channelOf(context, slot))
        slots(context).edit().remove(ID + slot).remove(SOUND + slot).remove(VIBRATE + slot).apply()
    }

    /** "Coral", "Chime", "Silent" or "Off", for the Notifications screen. */
    fun soundName(context: Context, slot: String): String {
        val c = channel(context, slot) ?: return context.getString(R.string.notify_sound_default)
        if (c.importance == NotificationManager.IMPORTANCE_NONE) return context.getString(R.string.notify_mode_off)
        val sound = c.sound ?: return context.getString(R.string.notify_mode_silent)
        Type.entries.firstOrNull { soundUri(context, it.sound) == sound }?.let { return context.getString(it.soundName) }
        SoundLibrary.nameOf(context, sound)?.let { return it }
        return try {
            RingtoneManager.getRingtone(context, sound)?.getTitle(context) ?: context.getString(R.string.notify_sound_default)
        } catch (e: Exception) {
            context.getString(R.string.notify_sound_default)
        }
    }

    private fun write(context: Context, list: List<ChatRule>) {
        val array = JSONArray()
        list.forEach { e ->
            val addresses = JSONArray()
            e.addresses.forEach { addresses.put(it) }
            array.put(JSONObject().put("key", e.key).put("addresses", addresses).put("name", e.name).put("mode", e.mode.name))
        }
        prefs(context).edit().putString(KEY_LIST, array.toString()).apply()
    }
}
