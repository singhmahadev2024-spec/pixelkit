package com.i3mitrakosh.sutrapix.web

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.Manifest
import android.content.pm.PackageManager
import android.webkit.ConsoleMessage
import android.webkit.PermissionRequest
import androidx.core.content.ContextCompat
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import androidx.webkit.WebViewAssetLoader
import com.i3mitrakosh.sutrapix.domain.AppSettings
import com.i3mitrakosh.sutrapix.domain.MenuData
import com.i3mitrakosh.sutrapix.data.FileSaver

/** Callbacks from the engine to the screen layer. */
interface EngineHost {
    fun onFullscreen(on: Boolean)
    fun onEngineReady()
    fun onEngineError(message: String)
    fun onBackNotConsumed()
    fun onUpdateRequested()
}

/**
 * Owns the single WebView that runs the Sutrapix engine (the same code as the website and desktop app).
 * It is created once per activity and re-attached by Compose, so tools keep their state while the user moves between modules.
 */
class Engine(private val activity: ComponentActivity, private val host: EngineHost) {

    private var chooserCallback: ValueCallback<Array<Uri>>? = null
    private val chooser: ActivityResultLauncher<Intent> =
        activity.registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
            chooserCallback?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(r.resultCode, r.data))
            chooserCallback = null
        }

    /** The page asked to use the camera (live photo): ask Android once, then tell the page the answer. */
    private var pendingCamera: PermissionRequest? = null
    private val cameraPermission: ActivityResultLauncher<String> =
        activity.registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            val r = pendingCamera
            pendingCamera = null
            if (r != null) { if (granted) r.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) else r.deny() }
        }

    /** One picker for images, PDFs and documents. Unknown extensions are dropped and the rest become MIME types. */
    private fun pickerIntent(params: WebChromeClient.FileChooserParams): Intent {
        val mimes = params.acceptTypes.flatMap { it.split(",") }.map { it.trim() }.filter { it.isNotEmpty() }
            .mapNotNull { t -> if (t.startsWith(".")) android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(t.removePrefix(".").lowercase()) else t }
            .distinct()
        return Intent(Intent.ACTION_GET_CONTENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = if (mimes.size == 1) mimes[0] else "*/*"
            if (mimes.size > 1) putExtra(Intent.EXTRA_MIME_TYPES, mimes.toTypedArray())
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE)
        }
    }

    private val saver = FileSaver(activity) { intent -> activity.runOnUiThread { runCatching { activity.startActivity(intent) } } }
    private val pickedDir: java.io.File = java.io.File(activity.cacheDir, "picked").also { d -> d.mkdirs(); d.listFiles()?.forEach { it.delete() } }
    private var pickId: String? = null
    private val picker: ActivityResultLauncher<Intent> =
        activity.registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
            val id = pickId ?: return@registerForActivityResult
            pickId = null
            val uris = ArrayList<Uri>()
            val d = r.data
            if (r.resultCode == android.app.Activity.RESULT_OK && d != null) {
                d.clipData?.let { c -> for (i in 0 until c.itemCount) uris.add(c.getItemAt(i).uri) }
                if (uris.isEmpty()) d.data?.let { uris.add(it) }
            }
            if (uris.isEmpty()) { pickDone(id, null, if (r.resultCode == android.app.Activity.RESULT_OK) "The file app returned no file (code ${r.resultCode}). Try choosing from Files > Recent or Downloads." else null); return@registerForActivityResult }
            Thread {
                try {
                    val arr = org.json.JSONArray()
                    uris.forEachIndexed { i, u ->
                        var name = "file_$i"
                        var size = 0L
                        activity.contentResolver.query(u, null, null, null, null)?.use { c ->
                            if (c.moveToFirst()) {
                                val n = c.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME)
                                if (n >= 0) c.getString(n)?.let { name = it }
                            }
                        }
                        val safe = name.replace(Regex("[^A-Za-z0-9._-]"), "_").take(80)
                        val f = java.io.File(pickedDir, "${System.currentTimeMillis()}_${i}_$safe")
                        activity.contentResolver.openInputStream(u)!!.use { inp -> f.outputStream().use { o -> inp.copyTo(o) } }
                        size = f.length()
                        val type = activity.contentResolver.getType(u) ?: ""
                        arr.put(org.json.JSONObject().put("file", f.name).put("name", name).put("type", type).put("size", size))
                    }
                    pickDone(id, arr.toString(), null)
                } catch (e: Throwable) { pickDone(id, null, e.message ?: "Could not read the file") }
            }.start()
        }

    /** Files shared to the app from another app: copy them into the private cache, then hand them to the page. */
    fun receive(uris: List<Uri>) {
        if (uris.isEmpty()) return
        Thread {
            val arr = org.json.JSONArray()
            for ((i, u) in uris.withIndex()) runCatching {
                var name = "shared_$i"
                activity.contentResolver.query(u, null, null, null, null)?.use { c ->
                    if (c.moveToFirst()) { val n = c.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME); if (n >= 0) c.getString(n)?.let { name = it } }
                }
                val safe = name.replace(Regex("[^A-Za-z0-9._-]"), "_").take(80)
                val f = java.io.File(pickedDir, "${System.currentTimeMillis()}_s${i}_$safe")
                activity.contentResolver.openInputStream(u)!!.use { inp -> f.outputStream().use { o -> inp.copyTo(o) } }
                arr.put(org.json.JSONObject().put("file", f.name).put("name", name).put("type", activity.contentResolver.getType(u) ?: "").put("size", f.length()))
            }
            if (arr.length() > 0) js("(function t(n){if(window.PKShared){PKShared(" + arr.toString() + ")}else if(n<80){setTimeout(function(){t(n+1)},150)}})(0)")
        }.start()
    }

    private var shotId: String? = null
    private var shotFile: java.io.File? = null
    private val shot: ActivityResultLauncher<Uri> =
        activity.registerForActivityResult(ActivityResultContracts.TakePicture()) { ok ->
            val id = shotId ?: return@registerForActivityResult; shotId = null
            val f = shotFile
            if (ok && f != null && f.length() > 0) {
                val arr = org.json.JSONArray().put(org.json.JSONObject().put("file", f.name).put("name", f.name).put("type", "image/jpeg").put("size", f.length()))
                pickDone(id, arr.toString(), null)
            } else pickDone(id, null, if (ok) "The camera app returned an empty photo. Try again." else null)
        }
    private var shotAfterPerm: String? = null
    private val camAsk = activity.registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val id = shotAfterPerm ?: return@registerForActivityResult; shotAfterPerm = null
        if (granted) startShot(id) else pickDone(id, null, "Camera permission was refused. Allow Camera for Sutrapix in Android Settings > Apps.")
    }
    private fun startShot(id: String) {
        if (ContextCompat.checkSelfPermission(activity, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            shotAfterPerm = id; camAsk.launch(Manifest.permission.CAMERA); return
        }
        try {
            val f = java.io.File(pickedDir, "camera_" + System.currentTimeMillis() + ".jpg").also { it.createNewFile() }
            shotFile = f; shotId = id
            shot.launch(androidx.core.content.FileProvider.getUriForFile(activity, activity.packageName + ".fileprovider", f))
        } catch (e: Throwable) { shotId = null; pickDone(id, null, "The camera could not open: " + (e.message ?: "unknown error")) }
    }

    private fun postNote(title: String, body: String) {
        runCatching {
            val nm = activity.getSystemService(android.content.Context.NOTIFICATION_SERVICE) as android.app.NotificationManager
            if (android.os.Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(android.app.NotificationChannel("activity", "Activity", android.app.NotificationManager.IMPORTANCE_DEFAULT))
            val pi = android.app.PendingIntent.getActivity(activity, 1, Intent(activity, activity.javaClass).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), android.app.PendingIntent.FLAG_IMMUTABLE or android.app.PendingIntent.FLAG_UPDATE_CURRENT)
            val n = androidx.core.app.NotificationCompat.Builder(activity, "activity").setSmallIcon(android.R.drawable.stat_notify_more)
                .setContentTitle(title).setContentText(body).setStyle(androidx.core.app.NotificationCompat.BigTextStyle().bigText(body))
                .setContentIntent(pi).setAutoCancel(true).build()
            nm.notify((System.currentTimeMillis() and 0x7ffffff).toInt(), n)
        }
    }

    private val notifPerm = activity.registerForActivityResult(ActivityResultContracts.RequestPermission()) { }
    fun askNotifications() {
        if (android.os.Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(activity, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            runCatching { notifPerm.launch(Manifest.permission.POST_NOTIFICATIONS) }
    }

    private fun pickDone(id: String, json: String?, err: String?) {
        val js = "window.PKPicked&&window.PKPicked(" + org.json.JSONObject.quote(id) + "," + (json ?: "null") + "," + (if (err == null) "null" else org.json.JSONObject.quote(err)) + ")"
        activity.runOnUiThread { webView.evaluateJavascript(js, null) }
    }

    private fun startPick(accept: String, multiple: Boolean, id: String) {
        askNotifications()
        val types = accept.split(',').map { it.trim() }.filter { it.contains('/') }.ifEmpty { listOf("*/*") }
        val i = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = if (types.size == 1) types[0] else "*/*"
            if (types.size > 1) putExtra(Intent.EXTRA_MIME_TYPES, types.toTypedArray())
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple)
        }
        pickId = id
        try { picker.launch(i) }
        catch (e: Throwable) { pickId = null; pickDone(id, null, "No file picker found on this device") }
    }

    private val bridge = WebBridge(
        saver,
        onCheckUpdates = { activity.runOnUiThread { host.onUpdateRequested() } },
        openExternal = { u -> activity.runOnUiThread { runCatching { activity.startActivity(Intent(Intent.ACTION_VIEW, u)) } } },
        backResult = { consumed -> activity.runOnUiThread { if (!consumed) host.onBackNotConsumed() } },
        fullscreen = { on -> activity.runOnUiThread { host.onFullscreen(on) } },
        pickFiles = { accept, multiple, id -> activity.runOnUiThread { startPick(accept, multiple, id) } },
        pickedDir = pickedDir,
        takePhoto = { id -> activity.runOnUiThread { startShot(id) } },
        notifyUser = { t, b -> postNote(t, b) },
    )
    private val loader = WebViewAssetLoader.Builder()
        .setDomain(DOMAIN)
        .addPathHandler("/app/", WebAssets(activity))
        .build()

    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    val webView: WebView = WebView(activity).apply {
        setBackgroundColor(Color.parseColor("#FCF7EC"))
        overScrollMode = WebView.OVER_SCROLL_NEVER
        if (activity.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0) WebView.setWebContentsDebuggingEnabled(true)
        settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = false
            allowContentAccess = true   // the file chooser hands back content:// addresses; the page must be allowed to read them
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setSupportZoom(false)
            builtInZoomControls = false
            mediaPlaybackRequiresUserGesture = true
            cacheMode = WebSettings.LOAD_DEFAULT
        }
        addJavascriptInterface(bridge, "PKNative")
        webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                loader.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.host == DOMAIN) return false
                runCatching { activity.startActivity(Intent(Intent.ACTION_VIEW, request.url)) }
                return true
            }

            override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
                // the page ran out of memory (usually a very large file): restart cleanly instead of freezing or closing
                activity.runOnUiThread {
                    android.widget.Toast.makeText(activity, "Sutrapix restarted: that file was too big for this phone's memory. Try a smaller file or fewer at once.", android.widget.Toast.LENGTH_LONG).show()
                    activity.recreate()
                }
                return true
            }

            override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) { failed = false }

            override fun onPageFinished(view: WebView, url: String) { if (!failed) { host.onEngineReady(); askNotifications() } }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) { failed = true; host.onEngineError(error.description?.toString() ?: "The engine could not start") }
            }
        }
        webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(w: WebView, cb: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                chooserCallback?.onReceiveValue(null)
                chooserCallback = cb
                return try { chooser.launch(pickerIntent(params)); true }
                catch (e: ActivityNotFoundException) { chooserCallback = null; false }
            }
            override fun onPermissionRequest(request: PermissionRequest) {
                activity.runOnUiThread {
                    val wantsCamera = request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
                    val onlyCamera = request.resources.all { it == PermissionRequest.RESOURCE_VIDEO_CAPTURE }
                    if (!wantsCamera || !onlyCamera) { request.deny(); return@runOnUiThread }
                    if (ContextCompat.checkSelfPermission(activity, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE))
                    } else {
                        pendingCamera?.deny()
                        pendingCamera = request
                        cameraPermission.launch(Manifest.permission.CAMERA)
                    }
                }
            }
            override fun onConsoleMessage(m: ConsoleMessage): Boolean = true
        }
    }

    private var failed = false

    fun load() { failed = false; webView.loadUrl("https://$DOMAIN/app/index.html") }

    /** Switch to a module. Retries briefly in case the engine is still starting. */
    fun go(moduleId: String) = js("(function t(n){if(window.pkGo){pkGo('" + moduleId.replace("'", "") + "')}else if(n<60){setTimeout(function(){t(n+1)},100)}})(0)")

    fun openSettings() = js("window.PKUI&&PKUI.settings()")

    /** Opens [toolId] inside [moduleId] (used by the Home shortcuts); waits until the engine is ready. */
    fun openTool(moduleId: String, toolId: String) = js("(function t(n){if(window.pkGo&&window.pkMenuPick){pkGo('" + moduleId.replace("'", "") + "');pkMenuPick('tools','" + toolId.replace("'", "") + "')}else if(n<60){setTimeout(function(){t(n+1)},100)}})(0)")

    fun toggleTools() = js("window.pkSide&&pkSide()")

    /** The tools (or Biodata categories) of the current module, as one list for the native side menu. */
    fun readMenu(done: (MenuData?) -> Unit) {
        activity.runOnUiThread {
            webView.evaluateJavascript("(window.pkMenu?pkMenu():'')") { raw ->
                done(try { MenuData.parse(raw) } catch (e: Exception) { null })
            }
        }
    }

    fun pickMenu(kind: String, id: String) = js("window.pkMenuPick&&pkMenuPick('" + kind.replace("'", "") + "','" + id.replace("'", "").replace("\\", "") + "')")

    /** Reads the engine's current switches (connection mode, theme, save location, stats, signed-in name). */
    fun readSettings(done: (AppSettings) -> Unit) {
        activity.runOnUiThread {
            webView.evaluateJavascript("window.pkGetSettings?pkGetSettings():null") { r ->
                if (r == null || r == "null") return@evaluateJavascript
                val inner = runCatching { org.json.JSONTokener(r).nextValue() as? String }.getOrNull() ?: return@evaluateJavascript
                AppSettings.parse(inner)?.let(done)
            }
        }
    }

    fun applySettings(s: AppSettings) = js("window.pkApplySettings&&pkApplySettings(" + s.toJson() + ")")

    /** Clears the engine's HTTP cache and the temporary files the shell keeps (saved copies, downloaded updates). */
    fun clearCaches(): Int {
        var n = 0
        activity.runOnUiThread { webView.clearCache(true) }
        for (d in listOf("saves", "updates")) java.io.File(activity.cacheDir, d).listFiles()?.forEach { if (it.deleteRecursively()) n++ }
        return n
    }

    fun openAccount() = js("window.PKAccount&&PKAccount.open()")

    /** Finishes a browser sign-in (Google, GitHub, Microsoft) that returned through sutrapix://auth?code=... */
    fun authCode(code: String) {
        if (!Regex("[A-Za-z0-9_-]{10,100}").matches(code)) return
        js("(function t(n){if(window.PKAuthCode){PKAuthCode('$code')}else if(n<50){setTimeout(function(){t(n+1)},200)}})(0)")
    }

    /** Asks the engine to close a dialog or step back first; it answers through [WebBridge.backResult]. */
    fun back() {
        webView.evaluateJavascript("(function(){return typeof window.PKBackNative==='function'?(PKBackNative(),1):0})()") { r ->
            if (r != "1") host.onBackNotConsumed()
        }
    }

    fun destroy() { webView.removeJavascriptInterface("PKNative"); webView.destroy() }

    private fun js(code: String) { activity.runOnUiThread { webView.evaluateJavascript(code, null) } }

    companion object { const val DOMAIN = "appassets.androidplatform.net" }
}
