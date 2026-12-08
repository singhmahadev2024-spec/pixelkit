package com.i3mitrakosh.sutrapix.data

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.core.content.FileProvider
import java.io.File
import java.io.FileOutputStream

/** Result of a save, sent back to the web engine as JSON. */
data class SaveResult(val ok: Boolean, val where: String = "", val uri: String = "", val error: String = "", val canceled: Boolean = false)

/**
 * Receives a file in chunks from the engine and then either stores it in Downloads/Sutrapix (MediaStore, no
 * storage permission needed) or hands it to Android's share sheet. Android 7-9 always use the share sheet.
 */
class FileSaver(private val context: Context, private val launchShare: (Intent) -> Unit) {
    private var out: FileOutputStream? = null
    private var temp: File? = null
    private var name = "file"
    private var mime = "application/octet-stream"
    private var shareOnly = false

    @Synchronized
    fun begin(fileName: String, mimeType: String, share: Boolean) {
        abort()
        name = clean(fileName)
        mime = mimeType.ifBlank { "application/octet-stream" }
        shareOnly = share || Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
        val dir = File(context.cacheDir, "saves").apply { mkdirs() }
        dir.listFiles()?.forEach { if (System.currentTimeMillis() - it.lastModified() > 3_600_000L) it.delete() }
        temp = File(dir, name)
        out = FileOutputStream(temp!!)
    }

    @Synchronized
    fun chunk(bytes: ByteArray) { out?.write(bytes) }

    @Synchronized
    fun finish(): SaveResult {
        val file = temp ?: return SaveResult(false, error = "Nothing to save")
        return try {
            out?.flush(); out?.close(); out = null
            if (shareOnly) share(file) else toDownloads(file)
        } catch (e: Exception) {
            SaveResult(false, error = e.message ?: "Could not save")
        } finally {
            if (!shareOnly) file.delete()
            temp = null
        }
    }

    @Synchronized
    fun abort() {
        runCatching { out?.close() }
        out = null
        temp?.delete(); temp = null
    }

    private fun toDownloads(file: File): SaveResult {
        val resolver = context.contentResolver
        val values = ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, name)
            put(MediaStore.Downloads.MIME_TYPE, mime)
            put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Sutrapix")
            put(MediaStore.Downloads.IS_PENDING, 1)
        }
        val uri: Uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
            ?: return SaveResult(false, error = "Downloads folder is not available")
        resolver.openOutputStream(uri)?.use { o -> file.inputStream().use { it.copyTo(o) } }
            ?: return SaveResult(false, error = "Could not write the file")
        resolver.update(uri, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
        notifySaved(uri, "Downloads/Sutrapix")
        return SaveResult(true, where = "Downloads/Sutrapix", uri = uri.toString())
    }

    /** Posts a normal Android notification ("Saved to Downloads/Sutrapix") that opens the file when tapped. */
    private fun notifySaved(uri: Uri, where: String) {
        runCatching {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as android.app.NotificationManager
            if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(android.app.NotificationChannel("saved", "Saved files", android.app.NotificationManager.IMPORTANCE_DEFAULT))
            val open = Intent(Intent.ACTION_VIEW).setDataAndType(uri, mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            val pi = android.app.PendingIntent.getActivity(context, (System.currentTimeMillis() and 0xffffff).toInt(), open, android.app.PendingIntent.FLAG_IMMUTABLE or android.app.PendingIntent.FLAG_UPDATE_CURRENT)
            val n = androidx.core.app.NotificationCompat.Builder(context, "saved")
                .setSmallIcon(android.R.drawable.stat_sys_download_done)
                .setContentTitle("Saved: " + name)
                .setContentText("In " + where + " - tap to open")
                .setContentIntent(pi).setAutoCancel(true).build()
            nm.notify((System.currentTimeMillis() and 0x7ffffff).toInt(), n)
        }
    }

    private fun share(file: File): SaveResult {
        val uri = FileProvider.getUriForFile(context, context.packageName + ".fileprovider", file)
        val send = Intent(Intent.ACTION_SEND).apply {
            type = mime
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_TITLE, name)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        launchShare(Intent.createChooser(send, "Save " + name).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
        return SaveResult(true, where = "the share sheet", uri = uri.toString())
    }

    private fun clean(n: String): String {
        val s = n.substringAfterLast('/').replace(Regex("[\\\\:*?\"<>|\\u0000-\\u001f]"), "_").trim().trimStart('.')
        return s.ifBlank { "file" }.take(120)
    }
}
