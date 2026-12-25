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
 * messages; group chats count as personal), and each type has its own Android notification channel, so its sound,
 * vibration and importance are set in the phone's own accessible settings screen.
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

    fun keyOf(addresses: List<String>): String = addresses.map { Recipients.key(it) }.distinct().sorted().joinToString(",")

    fun createChannels(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java)
        OLD_CHANNELS.forEach { manager.deleteNotificationChannel(it) }
        manager.createNotificationChannelGroup(NotificationChannelGroup(GROUP_TYPES, context.getString(R.string.notify_group_types)))
        manager.createNotificationChannelGroup(NotificationChannelGroup(GROUP_OWN, context.getString(R.string.notify_group_own)))
        Type.entries.forEach { type ->
            manager.createNotificationChannel(
                NotificationChannel(type.channel, context.getString(type.title), NotificationManager.IMPORTANCE_HIGH).apply {
                    group = GROUP_TYPES
                    setShowBadge(true)
                    setSound(soundUri(context, type.sound), notificationAudio)
                    enableVibration(true)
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
            if (manager.getNotificationChannel(entry.ownChannel) == null) {
                val base = manager.getNotificationChannel(entry.type.channel)
                manager.createNotificationChannel(
                    NotificationChannel(entry.ownChannel, name, base?.importance ?: NotificationManager.IMPORTANCE_HIGH).apply {
                        group = GROUP_OWN
                        description = context.getString(R.string.notify_own_channel_description, context.getString(entry.type.title))
                        base?.let {
                            setSound(it.sound, it.audioAttributes)
                            enableVibration(it.shouldVibrate())
                            vibrationPattern = it.vibrationPattern
                        }
                    }
                )
            }
        } else {
            manager.deleteNotificationChannel(entry.ownChannel)
        }
        return entry
    }

    /** Takes a chat off the exception list, so it follows its type again. */
    @Synchronized
    fun remove(context: Context, key: String) {
        val entry = all(context).firstOrNull { it.key == key } ?: return
        context.getSystemService(NotificationManager::class.java).deleteNotificationChannel(entry.ownChannel)
        write(context, all(context).filter { it.key != key })
    }

    /** The channel for a new message in this chat, or null when its notifications are off. */
    fun channelFor(context: Context, addresses: List<String>): String? {
        val entry = find(context, addresses) ?: return typeOf(addresses).channel
        return when (entry.mode) {
            Mode.OFF -> null
            Mode.SILENT -> CHANNEL_SILENT
            Mode.OWN_SOUND -> {
                // Made again if the phone's settings removed it.
                if (context.getSystemService(NotificationManager::class.java).getNotificationChannel(entry.ownChannel) == null) {
                    set(context, entry.addresses, entry.name, entry.mode)
                }
                entry.ownChannel
            }
        }
    }

    /** Opens the phone's own screen for a channel: sound, vibration, pop-up and the rest. */
    fun settingsIntent(context: Context, channel: String): Intent =
        Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
            .putExtra(Settings.EXTRA_CHANNEL_ID, channel)

    /** "Coral", "Chime", "Silent" or "Off", for the Notifications screen. */
    fun soundName(context: Context, channel: String): String {
        val c = context.getSystemService(NotificationManager::class.java).getNotificationChannel(channel)
            ?: return context.getString(R.string.notify_sound_default)
        if (c.importance == NotificationManager.IMPORTANCE_NONE) return context.getString(R.string.notify_mode_off)
        val sound = c.sound ?: return context.getString(R.string.notify_mode_silent)
        Type.entries.firstOrNull { soundUri(context, it.sound) == sound }?.let { return context.getString(it.soundName) }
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
