package com.i3mitrakosh.sutrapix.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import com.i3mitrakosh.sutrapix.domain.AppModule
import com.i3mitrakosh.sutrapix.domain.AppSettings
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
)

class MainViewModel(app: Application) : AndroidViewModel(app) {
    private val prefs = (app as SutrapixApp).container.prefs
    private val _state = MutableStateFlow(UiState(module = Modules.byId(prefs.lastModule)))
    val state: StateFlow<UiState> = _state.asStateFlow()

    fun select(m: AppModule) { prefs.lastModule = m.id; _state.update { it.copy(module = m) } }
    fun onReady() = _state.update { it.copy(ready = true, error = null) }
    fun onError(msg: String) = _state.update { it.copy(ready = false, error = msg) }
    fun onRetry() = _state.update { it.copy(ready = false, error = null) }
    fun setSettings(s: AppSettings) = _state.update { it.copy(settings = s) }
    fun showSettings(show: Boolean) = _state.update { it.copy(showSettings = show) }
    fun showAbout(show: Boolean) = _state.update { it.copy(showAbout = show) }
}
