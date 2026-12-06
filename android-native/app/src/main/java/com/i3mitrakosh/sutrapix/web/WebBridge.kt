package com.i3mitrakosh.sutrapix.web

import android.content.Intent
import android.net.Uri
import android.util.Base64
import android.webkit.JavascriptInterface
import com.i3mitrakosh.sutrapix.BuildConfig
import com.i3mitrakosh.sutrapix.core.FileSaver
import com.i3mitrakosh.sutrapix.core.UpdateInstaller
import org.json.JSONObject

/**
 * The only door between the web engine and Android. Exposed to JavaScript as `window.PKNative`.
 * Every method validates its input; the page can only reach what is listed here.
 */
class WebBridge(
    private val saver: FileSaver,
    private val updater: UpdateInstaller,
    private val openExternal: (Uri) -> Unit,
    private val backResult: (Boolean) -> Unit,
) {
    @JavascriptInterface fun begin(name: String, mime: String, share: Boolean) = saver.begin(name, mime, share)

    @JavascriptInterface fun chunk(b64: String) = saver.chunk(Base64.decode(b64, Base64.DEFAULT))

    @JavascriptInterface fun finish(): String {
        val r = saver.finish()
        return JSONObject().put("ok", r.ok).put("where", r.where).put("uri", r.uri).put("error", r.error).put("canceled", r.canceled).toString()
    }

    @JavascriptInterface fun abort() = saver.abort()

    @JavascriptInterface fun backResult(consumed: Boolean) = backResult.invoke(consumed)

    @JavascriptInterface fun installUpdate(url: String) = updater.install(url)

    @JavascriptInterface fun openUrl(url: String) {
        val u = Uri.parse(url)
        if (u.scheme == "https" || u.scheme == "http") openExternal(u)
    }

    @JavascriptInterface fun version(): String = BuildConfig.VERSION_NAME
}
