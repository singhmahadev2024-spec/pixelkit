package com.i3mitrakosh.sutrapix.web

import android.content.Intent
import android.net.Uri
import android.util.Base64
import android.webkit.JavascriptInterface
import com.i3mitrakosh.sutrapix.BuildConfig
import com.i3mitrakosh.sutrapix.data.FileSaver
import org.json.JSONObject

/**
 * The only door between the web engine and Android. Exposed to JavaScript as `window.PKNative`.
 * Every method validates its input; the page can only reach what is listed here.
 */
class WebBridge(
    private val saver: FileSaver,
    private val onCheckUpdates: () -> Unit,
    private val openExternal: (Uri) -> Unit,
    private val backResult: (Boolean) -> Unit,
    private val fullscreen: (Boolean) -> Unit,
    private val pickFiles: (String, Boolean, String) -> Unit = { _, _, _ -> },
    private val pickedDir: java.io.File? = null,
    private val takePhoto: (String) -> Unit = {},
    private val notifyUser: (String, String) -> Unit = { _, _ -> },
) {
    @JavascriptInterface fun installUpdate(url: String) = onCheckUpdates()

    @JavascriptInterface fun begin(name: String, mime: String, share: Boolean) = saver.begin(name, mime, share)

    @JavascriptInterface fun chunk(b64: String) = saver.chunk(Base64.decode(b64, Base64.DEFAULT))

    @JavascriptInterface fun finish(): String {
        val r = saver.finish()
        return JSONObject().put("ok", r.ok).put("where", r.where).put("uri", r.uri).put("error", r.error).put("canceled", r.canceled).toString()
    }

    @JavascriptInterface fun abort() = saver.abort()

    @JavascriptInterface fun backResult(consumed: Boolean) = backResult.invoke(consumed)

    /** The web Settings dialog's "Check now" button; the native shell does the checking. */
    /** Full-screen editors and previews ask the native shell to hide its bars so they get the whole screen. */
    @JavascriptInterface fun fullscreen(on: Boolean) = fullscreen.invoke(on)

    /** Opens the system file picker without going through the WebView chooser; result arrives via window.PKPicked. */
    @JavascriptInterface fun pickFiles(accept: String, multiple: Boolean, requestId: String) = pickFiles.invoke(accept, multiple, requestId)

    /** Reads a slice (base64) of a file the picker copied into the app's cache. */
    @JavascriptInterface fun pickedChunk(name: String, offset: Double, len: Int): String {
        val d = pickedDir ?: return ""
        val f = java.io.File(d, java.io.File(name).name)
        if (!f.isFile) return ""
        java.io.RandomAccessFile(f, "r").use { r ->
            r.seek(offset.toLong())
            val buf = ByteArray(minOf(len, 1_500_000))
            val n = r.read(buf)
            return if (n <= 0) "" else Base64.encodeToString(buf, 0, n, Base64.NO_WRAP)
        }
    }

    /** Opens the device camera app and returns the photo through window.PKPicked, like pickFiles. */
    @JavascriptInterface fun takePhoto(requestId: String) = takePhoto.invoke(requestId)

    /** Shows an Android system notification (visible outside the app). */
    @JavascriptInterface fun notify(title: String, body: String) = notifyUser(title.take(120), body.take(300))

    @JavascriptInterface fun checkUpdates() = onCheckUpdates()

    @JavascriptInterface fun openUrl(url: String) {
        val u = Uri.parse(url)
        if (u.scheme == "https" || u.scheme == "http") openExternal(u)
    }

    @JavascriptInterface fun version(): String = BuildConfig.VERSION_NAME
}
