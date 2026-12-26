package com.naanumv.sms.update

import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import org.json.JSONArray
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * Finds a newer released version of MV SMS and downloads it. Only releases whose tag starts with
 * [TAG_PREFIX] in the app's repository count; test builds and anything else are ignored.
 * Nothing installs by itself: the person chooses Install, and the phone's installer asks too.
 */
object Updates {
    const val TAG_PREFIX = "mvsms-v"
    private const val RELEASES = "https://api.github.com/repos/naanumv/julud-website/releases?per_page=30"
    private const val ASSET = "MV-SMS.apk"

    data class Release(val versionName: String, val versionCode: Long, val notes: String, val apkUrl: String, val size: Long)

    fun installedCode(context: Context): Long = info(context, context.packageName)?.let { code(it) } ?: 0L

    fun installedName(context: Context): String = info(context, context.packageName)?.versionName.orEmpty()

    /** The newest release, or null when there is none. Throws when the check can't be made. */
    fun latest(): Release? {
        val json = get(RELEASES)
        val array = JSONArray(json)
        val found = ArrayList<Release>()
        for (i in 0 until array.length()) {
            val r = array.getJSONObject(i)
            if (r.optBoolean("draft") || r.optBoolean("prerelease")) continue
            val tag = r.optString("tag_name")
            if (!tag.startsWith(TAG_PREFIX)) continue
            val name = tag.removePrefix(TAG_PREFIX)
            // "1.0.57" is version 57: the last part is the build number.
            val code = name.substringAfterLast('.').toLongOrNull() ?: continue
            val assets = r.optJSONArray("assets") ?: continue
            for (j in 0 until assets.length()) {
                val a = assets.getJSONObject(j)
                if (a.optString("name") == ASSET) {
                    found.add(Release(name, code, r.optString("body").trim(), a.getString("browser_download_url"), a.optLong("size")))
                }
            }
        }
        return found.maxByOrNull { it.versionCode }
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
     * True when the downloaded file is MV SMS, newer than this app, and signed with the same key,
     * so it installs over this one and can't be someone else's app.
     */
    fun verify(context: Context, file: File, release: Release): Boolean {
        val pm = context.packageManager
        val flags = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else @Suppress("DEPRECATION") PackageManager.GET_SIGNATURES
        val archive = archiveInfo(pm, file, flags) ?: return false
        if (archive.packageName != context.packageName) return false
        if (code(archive) != release.versionCode || code(archive) <= installedCode(context)) return false
        val mine = info(context, context.packageName, flags) ?: return false
        return signers(mine).isNotEmpty() && signers(mine) == signers(archive)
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
                setRequestProperty("Accept", "application/vnd.github+json, application/octet-stream")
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
