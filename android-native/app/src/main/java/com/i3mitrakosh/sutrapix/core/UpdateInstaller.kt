package com.i3mitrakosh.sutrapix.core

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/** Downloads a new release APK inside the app and opens Android's installer. Only GitHub release hosts are accepted. */
class UpdateInstaller(
    private val context: Context,
    private val startActivity: (Intent) -> Unit,
    private val progress: (done: Long, total: Long) -> Unit,
    private val state: (message: String) -> Unit,
) {
    @Volatile private var running = false

    fun install(url: String) {
        if (running) return
        val u = runCatching { URL(url) }.getOrNull()
        val hostOk = u != null && u.protocol == "https" && (u.host == "github.com" || u.host.endsWith(".githubusercontent.com"))
        if (!hostOk) { state("This update link is not trusted."); return }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !context.packageManager.canRequestPackageInstalls()) {
            state("Allow Sutrapix to install updates on the next screen, come back and tap Update now again.")
            startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + context.packageName)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            return
        }
        running = true
        Thread {
            try {
                val dir = File(context.cacheDir, "updates").apply { mkdirs() }
                val apk = File(dir, "Sutrapix-update.apk")
                var conn = u!!.openConnection() as HttpURLConnection
                conn.instanceFollowRedirects = true
                conn.connectTimeout = 15_000; conn.readTimeout = 30_000
                var hops = 0
                while (conn.responseCode in 300..399 && hops++ < 5) {
                    val next = URL(conn.getHeaderField("Location"))
                    if (next.protocol != "https") throw IllegalStateException("Insecure redirect")
                    conn.disconnect()
                    conn = next.openConnection() as HttpURLConnection
                    conn.connectTimeout = 15_000; conn.readTimeout = 30_000
                }
                if (conn.responseCode != 200) throw IllegalStateException("Server answered " + conn.responseCode)
                val total = conn.contentLength.toLong()
                var done = 0L; var last = 0L
                conn.inputStream.use { input ->
                    apk.outputStream().use { o ->
                        val buf = ByteArray(64 * 1024)
                        while (true) {
                            val n = input.read(buf); if (n < 0) break
                            o.write(buf, 0, n); done += n
                            val now = System.currentTimeMillis()
                            if (now - last > 250) { last = now; progress(done, total) }
                        }
                    }
                }
                if (total > 0 && done != total) throw IllegalStateException("Download was cut short")
                state("Installing…")
                val uri = FileProvider.getUriForFile(context, context.packageName + ".fileprovider", apk)
                startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK))
            } catch (e: Exception) {
                state("Could not update inside the app: " + (e.message ?: "unknown error").take(80))
            } finally {
                running = false
            }
        }.start()
    }
}
