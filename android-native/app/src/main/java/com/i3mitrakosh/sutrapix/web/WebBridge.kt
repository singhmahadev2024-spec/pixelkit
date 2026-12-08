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

    @JavascriptInterface fun checkUpdates() = onCheckUpdates()

    @JavascriptInterface fun openUrl(url: String) {
        val u = Uri.parse(url)
        if (u.scheme == "https" || u.scheme == "http") openExternal(u)
    }

    @JavascriptInterface fun version(): String = BuildConfig.VERSION_NAME
}
