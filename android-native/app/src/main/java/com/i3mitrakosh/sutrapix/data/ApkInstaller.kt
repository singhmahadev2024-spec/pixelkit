package com.i3mitrakosh.sutrapix.data

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import kotlin.coroutines.coroutineContext

/** Downloads a release APK into the app cache and builds the intents that install it. Only GitHub hosts are trusted. */
class ApkInstaller(private val context: Context) {

    /** True when this app and the downloaded file are signed with different keys (Android then refuses to update). */
    @Suppress("DEPRECATION")
    fun signedDifferently(apk: File): Boolean = runCatching {
        val pm = context.packageManager
        fun sigs(info: android.content.pm.PackageInfo?): Set<String> {
            if (info == null) return emptySet()
            val arr = if (Build.VERSION.SDK_INT >= 28) info.signingInfo?.apkContentsSigners else info.signatures
            return arr?.map { java.security.MessageDigest.getInstance("SHA-256").digest(it.toByteArray()).joinToString("") { b -> "%02x".format(b) } }?.toSet() ?: emptySet()
        }
        val flag = if (Build.VERSION.SDK_INT >= 28) android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES else android.content.pm.PackageManager.GET_SIGNATURES
        val mine = sigs(pm.getPackageInfo(context.packageName, flag))
        val theirs = sigs(pm.getPackageArchiveInfo(apk.path, flag))
        mine.isNotEmpty() && theirs.isNotEmpty() && mine.intersect(theirs).isEmpty()
    }.getOrDefault(false)

    fun uninstallIntent(): Intent =
        Intent(Intent.ACTION_DELETE, Uri.parse("package:" + context.packageName)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

    fun canInstall(): Boolean = Build.VERSION.SDK_INT < Build.VERSION_CODES.O || context.packageManager.canRequestPackageInstalls()

    fun permissionIntent(): Intent =
        Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + context.packageName)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

    fun installIntent(apk: File): Intent {
        val uri = FileProvider.getUriForFile(context, context.packageName + ".fileprovider", apk)
        return Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
    }

    /**
     * Installs through Android's PackageInstaller (a session owned by this app) instead of an ACTION_VIEW link,
     * which some phones hand to Google Play. Android still asks the person to confirm; the receiver opens that screen.
     */
    /** Phones whose makers block installs started through the session API ("INSTALL_FAILED_INTERNAL_ERROR: Permission Error"). */
    fun preferSystemScreen(): Boolean = Build.MANUFACTURER.lowercase().let { m -> listOf("xiaomi", "redmi", "poco", "oppo", "realme", "vivo", "iqoo", "huawei", "honor", "tecno", "infinix", "itel").any { m.contains(it) } }

    /**
     * Opens the phone's own package installer for this file. The installer app is picked by name (never Google Play,
     * which some phones choose for a plain APK link), and given permission to read the file.
     */
    fun installPackageIntent(apk: File): Intent {
        val uri = FileProvider.getUriForFile(context, context.packageName + ".fileprovider", apk)
        val view = Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        val pm = context.packageManager
        val installers = pm.queryIntentActivities(view, 0).map { it.activityInfo.packageName }.distinct().filter { it.contains("packageinstaller", true) && !it.contains("vending", true) }
        val pick = installers.firstOrNull { it == "com.google.android.packageinstaller" } ?: installers.firstOrNull { it == "com.miui.packageinstaller" } ?: installers.firstOrNull()
        if (pick != null) {
            view.setPackage(pick)
            runCatching { context.grantUriPermission(pick, uri, Intent.FLAG_GRANT_READ_URI_PERMISSION) }
            return view
        }
        @Suppress("DEPRECATION")
        return Intent(Intent.ACTION_INSTALL_PACKAGE).setData(uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
    }

    /** Keeps a copy in Downloads/Sutrapix so the update can always be opened by hand from the Files app. Returns where it is, or null. */
    suspend fun saveToDownloads(apk: File, name: String): String? = withContext(Dispatchers.IO) {
        if (Build.VERSION.SDK_INT < 29) return@withContext null
        runCatching {
            val v = android.content.ContentValues().apply {
                put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, name)
                put(android.provider.MediaStore.MediaColumns.MIME_TYPE, "application/vnd.android.package-archive")
                put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, "Download/Sutrapix")
            }
            val uri = context.contentResolver.insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, v) ?: return@runCatching null
            context.contentResolver.openOutputStream(uri)?.use { o -> apk.inputStream().use { it.copyTo(o) } }
            "Downloads/Sutrapix/" + name
        }.getOrNull()
    }

    suspend fun installSession(apk: File) = withContext(Dispatchers.IO) {
        val pi = context.packageManager.packageInstaller
        val params = android.content.pm.PackageInstaller.SessionParams(android.content.pm.PackageInstaller.SessionParams.MODE_FULL_INSTALL)
        params.setSize(apk.length())
        if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(android.content.pm.PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        val id = pi.createSession(params)
        pi.openSession(id).use { session ->
            apk.inputStream().use { input -> session.openWrite("sutrapix-update", 0, apk.length()).use { out -> input.copyTo(out); session.fsync(out) } }
            val cb = android.app.PendingIntent.getBroadcast(context, id, Intent(context, InstallReceiver::class.java).setPackage(context.packageName),
                android.app.PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) android.app.PendingIntent.FLAG_MUTABLE else 0))
            session.commit(cb.intentSender)
        }
    }

    suspend fun download(url: String, onProgress: (done: Long, total: Long) -> Unit): File = withContext(Dispatchers.IO) {
        val first = runCatching { URL(url) }.getOrNull()
        require(first != null && trusted(first)) { "This update link is not trusted." }
        val dir = File(context.cacheDir, "updates").apply { mkdirs() }
        dir.listFiles()?.forEach { it.delete() }
        val apk = File(dir, "Sutrapix-update.apk")
        var conn = first.openConnection() as HttpURLConnection
        conn.connectTimeout = 15_000; conn.readTimeout = 30_000
        var hops = 0
        while (conn.responseCode in 300..399 && hops++ < 5) {
            val next = URL(conn.getHeaderField("Location"))
            require(trusted(next)) { "Unexpected redirect." }
            conn.disconnect()
            conn = next.openConnection() as HttpURLConnection
            conn.connectTimeout = 15_000; conn.readTimeout = 30_000
        }
        try {
            check(conn.responseCode == 200) { "Server answered " + conn.responseCode }
            val total = conn.contentLength.toLong()
            var done = 0L; var last = 0L
            conn.inputStream.use { input ->
                apk.outputStream().use { out ->
                    val buf = ByteArray(64 * 1024)
                    while (true) {
                        coroutineContext.ensureActive()
                        val n = input.read(buf); if (n < 0) break
                        out.write(buf, 0, n); done += n
                        val now = System.currentTimeMillis()
                        if (now - last > 200) { last = now; onProgress(done, total) }
                    }
                }
            }
            check(total <= 0 || done == total) { "The download was cut short." }
            onProgress(done, total)
            apk
        } catch (e: Exception) {
            apk.delete(); throw e
        } finally {
            conn.disconnect()
        }
    }

    private fun trusted(u: URL) = u.protocol == "https" && (u.host == "github.com" || u.host.endsWith(".githubusercontent.com"))
}
