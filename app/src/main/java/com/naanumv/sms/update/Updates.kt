package com.naanumv.sms.update

import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * Finds a newer published version of MV SMS and downloads it. A published version is described by one small public
 * file, sms/update.json in naanumv/mns-public, written only when the owner publishes from the MNS bot, as MNS TTS and
 * NGO Manager are (owner, 2026-12-26: read from there, never GitHub's releases list, which allows a shared internet
 * address only 60 checks an hour). Test builds are never in it. Nothing installs by itself: the person chooses
 * Install, and the phone's installer asks too.
 */
object Updates {
    private const val UPDATE_URL = "https://raw.githubusercontent.com/naanumv/mns-public/main/sms/update.json"

    data class Release(val versionName: String, val versionCode: Long, val notes: String, val apkUrl: String, val size: Long,
                       /** The file's SHA-256 fingerprint as published, checked before installing. */
                       val sha256: String)

    fun installedCode(context: Context): Long = info(context, context.packageName)?.let { code(it) } ?: 0L

    fun installedName(context: Context): String = info(context, context.packageName)?.versionName.orEmpty()

    /** The published version, or null when there is none yet. Throws when the check can't be made. */
    fun latest(): Release? {
        val json = try { get(UPDATE_URL) } catch (e: IllegalStateException) {
            // Nothing published yet: the file does not exist.
            if (e.message == "HTTP 404") return null else throw e
        }
        val o = JSONObject(json)
        val url = o.optString("url")
        // Only an https file on GitHub is taken, never any other address.
        if (!url.startsWith("https://github.com/naanumv/mns-public/releases/download/")) return null
        return Release(o.optString("versionName"), o.optLong("versionCode"), o.optString("notes").trim(), url, o.optLong("size"),
            o.optString("sha256").lowercase())
    }

    /** The newest release if it is newer than this app. */
    fun newer(context: Context): Release? = latest()?.takeIf { it.versionCode > installedCode(context) }

    /** Downloads the release's APK, calling [progress] with 0 to 100. */
    fun download(context: Context, release: Release, progress: (Int) -> Unit): File {
        val folder = File(context.cacheDir, "updates").apply { mkdirs() }
        folder.listFiles()?.forEach { it.delete() }
        val file = File(folder, "MV-SMS-${release.versionName}.apk")
        val connection = open(release.apkUrl)
        try {
            val total = connection.contentLengthLong.takeIf { it > 0 } ?: release.size
            connection.inputStream.use { input ->
                file.outputStream().use { output ->
                    val buffer = ByteArray(64 * 1024)
                    var done = 0L
                    var last = -1
                    while (true) {
                        val n = input.read(buffer)
                        if (n < 0) break
                        output.write(buffer, 0, n)
                        done += n
                        val percent = if (total > 0) ((done * 100) / total).toInt().coerceIn(0, 100) else -1
                        if (percent != last) {
                            last = percent
                            progress(percent)
                        }
                    }
                }
            }
        } finally {
            connection.disconnect()
        }
        return file
    }

    /**
     * True when the downloaded file is the one published (its fingerprint), MV SMS, newer than this app, and signed with
     * the same key, so it installs over this one and can't be someone else's app.
     */
    fun verify(context: Context, file: File, release: Release): Boolean {
        // The very file that was published: its fingerprint as update.json gives it.
        if (release.sha256.length != 64 || sha256(file) != release.sha256) return false
        val pm = context.packageManager
        val flags = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else @Suppress("DEPRECATION") PackageManager.GET_SIGNATURES
        val archive = archiveInfo(pm, file, flags) ?: return false
        if (archive.packageName != context.packageName) return false
        if (code(archive) != release.versionCode || code(archive) <= installedCode(context)) return false
        val mine = info(context, context.packageName, flags) ?: return false
        return signers(mine).isNotEmpty() && signers(mine) == signers(archive)
    }

    private fun sha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buffer = ByteArray(64 * 1024)
            while (true) { val n = input.read(buffer); if (n < 0) break; digest.update(buffer, 0, n) }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    private fun signers(info: PackageInfo): Set<String> {
        val sigs = if (Build.VERSION.SDK_INT >= 28) {
            info.signingInfo?.apkContentsSigners
        } else {
            @Suppress("DEPRECATION") info.signatures
        } ?: return emptySet()
        val sha = MessageDigest.getInstance("SHA-256")
        return sigs.map { s -> sha.digest(s.toByteArray()).joinToString("") { "%02x".format(it) } }.toSet()
    }

    @Suppress("DEPRECATION")
    private fun code(info: PackageInfo): Long = if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else info.versionCode.toLong()

    @Suppress("DEPRECATION")
    private fun info(context: Context, pkg: String, flags: Int = 0): PackageInfo? = try {
        if (Build.VERSION.SDK_INT >= 33) context.packageManager.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(flags.toLong()))
        else context.packageManager.getPackageInfo(pkg, flags)
    } catch (e: Exception) {
        null
    }

    @Suppress("DEPRECATION")
    private fun archiveInfo(pm: PackageManager, file: File, flags: Int): PackageInfo? =
        if (Build.VERSION.SDK_INT >= 33) pm.getPackageArchiveInfo(file.path, PackageManager.PackageInfoFlags.of(flags.toLong()))
        else pm.getPackageArchiveInfo(file.path, flags)

    private fun open(url: String): HttpURLConnection {
        var current = url
        repeat(5) {
            val c = (URL(current).openConnection() as HttpURLConnection).apply {
                connectTimeout = 15_000
                readTimeout = 30_000
                instanceFollowRedirects = false
                setRequestProperty("User-Agent", "MV-SMS")
                setRequestProperty("Accept", "application/json, application/octet-stream")
            }
            val status = c.responseCode
            if (status in 300..399) {
                current = c.getHeaderField("Location") ?: throw IllegalStateException("Bad redirect")
                c.disconnect()
                // Only follow to https addresses.
                if (!current.startsWith("https://")) throw IllegalStateException("Insecure redirect")
            } else if (status == 200) {
                return c
            } else {
                c.disconnect()
                throw IllegalStateException("HTTP $status")
            }
        }
        throw IllegalStateException("Too many redirects")
    }

    private fun get(url: String): String {
        val c = open(url)
        try {
            return c.inputStream.bufferedReader().use { it.readText() }
        } finally {
            c.disconnect()
        }
    }
}
