package com.i3mitrakosh.sutrapix.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import com.i3mitrakosh.sutrapix.domain.AppModule
import com.i3mitrakosh.sutrapix.domain.AppSettings
import com.i3mitrakosh.sutrapix.domain.MenuData
import com.i3mitrakosh.sutrapix.domain.Modules
import com.i3mitrakosh.sutrapix.SutrapixApp
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/** Everything the screen needs to draw itself. One immutable object, one source of truth. */
data class UiState(
    val module: AppModule = Modules.default,
    val ready: Boolean = false,
    val error: String? = null,
    val showAbout: Boolean = false,
    val showSettings: Boolean = false,
    val settings: AppSettings = AppSettings(),
    /** True while the native Home screen is showing instead of a module. */
    val home: Boolean = true,
    /** Bumps on every navigation request so the engine is told even when the module did not change. */
    val navSeq: Int = 0,
    /** A tool to open right after the module loads (Home shortcuts). */
    val pendingTool: String? = null,
    /** Hidden bars: a full-screen editor or preview is open inside the engine. */
    val fullscreen: Boolean = false,
    val menu: MenuData? = null,
)

class MainViewModel(app: Application) : AndroidViewModel(app) {
    private val prefs = (app as SutrapixApp).container.prefs
    private val _state = MutableStateFlow(UiState(module = Modules.byId(prefs.lastModule)))
    val state: StateFlow<UiState> = _state.asStateFlow()

    val lastModule: AppModule get() = Modules.byId(prefs.lastModule)
    fun select(m: AppModule) { prefs.lastModule = m.id; _state.update { it.copy(module = m, home = false, navSeq = it.navSeq + 1, pendingTool = null, menu = null) } }
    fun openTool(m: AppModule, toolId: String) { prefs.lastModule = m.id; _state.update { it.copy(module = m, home = false, navSeq = it.navSeq + 1, pendingTool = toolId, menu = null) } }
    fun goHome() = _state.update { it.copy(home = true, fullscreen = false) }
    fun clearPending() = _state.update { it.copy(pendingTool = null) }
    fun setFullscreen(on: Boolean) = _state.update { it.copy(fullscreen = on) }
    fun setMenu(m: MenuData?) = _state.update { it.copy(menu = m) }
    fun onReady() = _state.update { it.copy(ready = true, error = null) }
    fun onError(msg: String) = _state.update { it.copy(ready = false, error = msg) }
    fun onRetry() = _state.update { it.copy(ready = false, error = null) }
    fun setSettings(s: AppSettings) = _state.update { it.copy(settings = s) }
    fun showSettings(show: Boolean) = _state.update { it.copy(showSettings = show) }
    fun showAbout(show: Boolean) = _state.update { it.copy(showAbout = show) }
}
