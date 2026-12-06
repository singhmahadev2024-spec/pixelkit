package com.i3mitrakosh.sutrapix.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import com.i3mitrakosh.sutrapix.core.AppModule
import com.i3mitrakosh.sutrapix.core.Modules
import com.i3mitrakosh.sutrapix.core.Prefs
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
)

class MainViewModel(app: Application) : AndroidViewModel(app) {
    private val prefs = Prefs(app)
    private val _state = MutableStateFlow(UiState(module = Modules.byId(prefs.lastModule)))
    val state: StateFlow<UiState> = _state.asStateFlow()

    fun select(m: AppModule) { prefs.lastModule = m.id; _state.update { it.copy(module = m) } }
    fun onReady() = _state.update { it.copy(ready = true, error = null) }
    fun onError(msg: String) = _state.update { it.copy(ready = false, error = msg) }
    fun onRetry() = _state.update { it.copy(ready = false, error = null) }
    fun showAbout(show: Boolean) = _state.update { it.copy(showAbout = show) }
}
