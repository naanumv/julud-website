package com.naanumv.sms.util

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Xml
import org.xmlpull.v1.XmlPullParser
import java.io.InputStream
import java.util.zip.ZipInputStream

/**
 * Reads the words out of a shared or opened file: plain text (.txt and other text),
 * Word (.docx) and OpenDocument text (.odt). Older Word (.doc), RTF and PDF are not read.
 */
object DocumentText {
    /** Longest text taken from a file (about 130 joined SMS parts). */
    const val MAX_CHARS = 20_000
    private const val MAX_BYTES = 2_000_000
    private const val DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    private const val ODT = "application/vnd.oasis.opendocument.text"

    /** The file's text, or null when its kind can't be read. Runs on a background thread. */
    fun read(context: Context, uri: Uri, mimeType: String?): String? {
        val name = displayName(context, uri)?.lowercase().orEmpty()
        val type = (mimeType ?: context.contentResolver.getType(uri)).orEmpty().lowercase()
        return try {
            val text = when {
                type == DOCX || name.endsWith(".docx") -> fromZip(context, uri, "word/document.xml", word = true)
                type == ODT || name.endsWith(".odt") -> fromZip(context, uri, "content.xml", word = false)
                type.startsWith("text/") || name.endsWith(".txt") -> plain(context, uri)
                else -> null
            }
            text?.let { tidy(it) }
        } catch (e: Exception) {
            null
        }
    }

    private fun displayName(context: Context, uri: Uri): String? = try {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) c.getString(0) else null
        }
    } catch (e: Exception) {
        uri.lastPathSegment
    }

    private fun plain(context: Context, uri: Uri): String? {
        val bytes = context.contentResolver.openInputStream(uri)?.use { readLimited(it) } ?: return null
        return when {
            bytes.size >= 2 && bytes[0] == 0xFF.toByte() && bytes[1] == 0xFE.toByte() -> String(bytes, Charsets.UTF_16LE).drop(1)
            bytes.size >= 2 && bytes[0] == 0xFE.toByte() && bytes[1] == 0xFF.toByte() -> String(bytes, Charsets.UTF_16BE).drop(1)
            else -> String(bytes, Charsets.UTF_8).removePrefix("\uFEFF")
        }
    }

    private fun readLimited(input: InputStream): ByteArray {
        val out = java.io.ByteArrayOutputStream()
        val buffer = ByteArray(16 * 1024)
        while (out.size() < MAX_BYTES) {
            val n = input.read(buffer)
            if (n < 0) break
            out.write(buffer, 0, n)
        }
        return out.toByteArray()
    }

    /** Word keeps its text in word/document.xml, OpenDocument in content.xml. */
    private fun fromZip(context: Context, uri: Uri, entryName: String, word: Boolean): String? {
        context.contentResolver.openInputStream(uri)?.use { raw ->
            ZipInputStream(raw).use { zip ->
                var entry = zip.nextEntry
                while (entry != null) {
                    if (entry.name == entryName) return parseXml(zip, word)
                    entry = zip.nextEntry
                }
            }
        }
        return null
    }

    private fun parseXml(input: InputStream, word: Boolean): String {
        val parser = Xml.newPullParser()
        parser.setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES, false)
        parser.setInput(input, "UTF-8")
        val sb = StringBuilder()
        var inText = 0
        var event = parser.eventType
        while (event != XmlPullParser.END_DOCUMENT && sb.length < MAX_CHARS) {
            val tag = parser.name
            when (event) {
                XmlPullParser.START_TAG -> if (word) {
                    when (tag) {
                        "w:t" -> inText++
                        "w:tab" -> sb.append('\t')
                        "w:br", "w:cr" -> sb.append('\n')
                    }
                } else {
                    when (tag) {
                        "text:p", "text:h" -> inText++
                        "text:s" -> sb.append(" ".repeat(parser.getAttributeValue(null, "text:c")?.toIntOrNull() ?: 1))
                        "text:tab" -> sb.append('\t')
                        "text:line-break" -> sb.append('\n')
                    }
                }
                XmlPullParser.END_TAG -> if (word) {
                    when (tag) {
                        "w:t" -> inText--
                        "w:p" -> sb.append('\n')
                    }
                } else if (tag == "text:p" || tag == "text:h") {
                    inText--
                    sb.append('\n')
                }
                XmlPullParser.TEXT -> if (inText > 0) sb.append(parser.text)
            }
            event = parser.next()
        }
        return sb.toString()
    }

    private fun tidy(text: String): String =
        text.replace("\r\n", "\n").replace(Regex("\n{3,}"), "\n\n").trim().take(MAX_CHARS)
}
