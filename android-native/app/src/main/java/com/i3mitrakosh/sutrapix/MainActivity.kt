package com.i3mitrakosh.sutrapix

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import com.i3mitrakosh.sutrapix.ui.AppScreen
import com.i3mitrakosh.sutrapix.ui.MainViewModel
import com.i3mitrakosh.sutrapix.ui.SutrapixTheme
import com.i3mitrakosh.sutrapix.web.Engine
import com.i3mitrakosh.sutrapix.web.EngineHost

/** Single activity. Compose draws the native shell (top bar, drawer); the engine WebView draws the tools. */
class MainActivity : ComponentActivity(), EngineHost {
    private val vm: MainViewModel by viewModels()
    private lateinit var engine: Engine

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        engine = Engine(this, this)
        engine.load()
        setContent {
            SutrapixTheme {
                AppScreen(vm = vm, engine = engine, onRetry = { engine.load() })
            }
        }
    }

    override fun onEngineReady() = vm.onReady()
    override fun onEngineError(message: String) = vm.onError(message)
    override fun onBackNotConsumed() { finish() }

    override fun onDestroy() {
        if (isFinishing) engine.destroy()
        super.onDestroy()
    }
}
