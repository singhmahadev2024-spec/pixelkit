package com.i3mitrakosh.sutrapix

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import com.i3mitrakosh.sutrapix.ui.AppScreen
import androidx.lifecycle.lifecycleScope
import com.i3mitrakosh.sutrapix.ui.MainViewModel
import com.i3mitrakosh.sutrapix.ui.UpdateViewModel
import kotlinx.coroutines.launch
import com.i3mitrakosh.sutrapix.ui.SutrapixTheme
import com.i3mitrakosh.sutrapix.web.Engine
import com.i3mitrakosh.sutrapix.web.EngineHost

/** Single activity. Compose draws the native shell (top bar, drawer); the engine WebView draws the tools. */
class MainActivity : ComponentActivity(), EngineHost {
    private val vm: MainViewModel by viewModels()
    private val updates: UpdateViewModel by viewModels()
    private lateinit var engine: Engine

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        engine = Engine(this, this)
        engine.load()
        handleLink(intent)
        lifecycleScope.launch { updates.launch.collect { runCatching { startActivity(it) } } }
        setContent {
            val st by vm.state.collectAsState()
            SutrapixTheme(dark = when (st.settings.theme) { "dark" -> true; "light" -> false; else -> isSystemInDarkTheme() }) {
                AppScreen(vm = vm, updates = updates, engine = engine, onRetry = { engine.load() }, onExit = { finish() })
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleLink(intent)
    }

    private fun handleLink(i: Intent?) {
        if (i?.action == Intent.ACTION_SEND || i?.action == Intent.ACTION_SEND_MULTIPLE || (i?.action == Intent.ACTION_VIEW && i.data?.scheme.let { it == "content" || it == "file" })) {
            val uris = ArrayList<android.net.Uri>()
            @Suppress("DEPRECATION")
            when (i.action) {
                Intent.ACTION_SEND -> (i.getParcelableExtra<android.net.Uri>(Intent.EXTRA_STREAM))?.let { uris.add(it) }
                Intent.ACTION_SEND_MULTIPLE -> i.getParcelableArrayListExtra<android.net.Uri>(Intent.EXTRA_STREAM)?.let { uris.addAll(it) }
                else -> i.data?.let { uris.add(it) }
            }
            engine.receive(uris); return
        }
        val u = i?.data ?: return
        if (u.scheme == "sutrapix" && u.host == "auth") u.getQueryParameter("code")?.let { engine.authCode(it) }
    }

    override fun onEngineReady() {
        vm.onReady()
        engine.readSettings { s -> vm.setSettings(s); updates.check(manual = false, offlineMode = s.mode == "offline") }
    }

    override fun onPause() { super.onPause(); updates.appPaused() }
    override fun onResume() { super.onResume(); updates.resumeAfterPermission(); updates.appResumed() }

    override fun onUpdateRequested() = updates.check(manual = true, offlineMode = vm.state.value.settings.mode == "offline")
    override fun onEngineError(message: String) = vm.onError(message)
    override fun onBackNotConsumed() { if (vm.state.value.home) finish() else vm.goHome() }
    override fun onFullscreen(on: Boolean) = vm.setFullscreen(on)

    override fun onDestroy() {
        if (isFinishing) engine.destroy()
        super.onDestroy()
    }
}
