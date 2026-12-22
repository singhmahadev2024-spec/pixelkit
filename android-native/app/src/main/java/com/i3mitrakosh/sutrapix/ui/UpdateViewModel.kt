package com.i3mitrakosh.sutrapix.ui

import android.app.Application
import android.content.Intent
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.i3mitrakosh.sutrapix.BuildConfig
import com.i3mitrakosh.sutrapix.SutrapixApp
import com.i3mitrakosh.sutrapix.domain.UpdateInfo
import com.i3mitrakosh.sutrapix.domain.UpdateState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** Checks GitHub for a newer release, downloads it, and hands Android's installer an intent. No web page involved. */
class UpdateViewModel(app: Application) : AndroidViewModel(app) {
    private val c = (app as SutrapixApp).container
    private val _state = MutableStateFlow<UpdateState>(UpdateState.Idle)
    val state: StateFlow<UpdateState> = _state.asStateFlow()
    private val _launch = MutableSharedFlow<Intent>(extraBufferCapacity = 2, onBufferOverflow = BufferOverflow.DROP_OLDEST)
    /** Intents the activity should start (installer, permission screen). */
    val launch: SharedFlow<Intent> = _launch.asSharedFlow()
    private var job: Job? = null
    private var lastApk: java.io.File? = null
    private var lastInfo: UpdateInfo? = null
    private var fallbackTried = false
    private var savedAt: String? = null
    init {
        viewModelScope.launch {
            com.i3mitrakosh.sutrapix.data.InstallEvents.results.collect { (code, msg) ->
                if (_state.value !is UpdateState.Installing) return@collect
                if (msg == null) { _state.value = UpdateState.Idle; return@collect }
                val apk = lastApk
                val cancelled = code == android.content.pm.PackageInstaller.STATUS_FAILURE_ABORTED
                if (!cancelled && !fallbackTried && apk != null) {
                    // some phones refuse session installs: try Android's own install screen once
                    fallbackTried = true
                    if (runCatching { _launch.tryEmit(c.apkInstaller.installPackageIntent(apk)) }.getOrDefault(false)) return@collect
                }
                val where = savedAt?.let { "\n\nThe update file is saved in " + it + ". Open it from the Files app and tap Install." } ?: ""
                _state.value = UpdateState.Failed(msg + where)
            }
        }
    }

    /**
     * [manual] checks always show a result. Automatic ones stay silent unless an update exists.
     * In Offline mode an automatic check never runs, and a manual one asks first ([force] means they agreed).
     */
    fun check(manual: Boolean, offlineMode: Boolean, force: Boolean = false) {
        if (job?.isActive == true) return
        if (offlineMode && !force) { if (manual) _state.value = UpdateState.OfflineModeBlocked; return }
        if (!manual) {
            val last = c.prefs.lastUpdateCheck
            if (System.currentTimeMillis() - last < 20 * 3600_000L) return
        }
        if (!c.connectivity.isOnline()) { if (manual) _state.value = UpdateState.Failed("No internet connection. Connect to Wi-Fi or mobile data and try again."); return }
        if (manual) _state.value = UpdateState.Checking
        job = viewModelScope.launch {
            try {
                val info = c.updateRepository.newerThan(BuildConfig.VERSION_NAME)
                c.prefs.lastUpdateCheck = System.currentTimeMillis()
                _state.value = when {
                    info != null -> UpdateState.Available(info)
                    manual -> UpdateState.UpToDate(BuildConfig.VERSION_NAME)
                    else -> UpdateState.Idle
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (manual) _state.value = UpdateState.Failed("Could not reach the update server. Try again in a moment.") else _state.value = UpdateState.Idle
            }
        }
    }

    fun install(info: UpdateInfo) {
        if (job?.isActive == true) return
        if (!c.apkInstaller.canInstall()) { _state.value = UpdateState.NeedsPermission(info); return }
        _state.value = UpdateState.Downloading(info, 0, info.sizeBytes)
        job = viewModelScope.launch {
            try {
                val apk = c.apkInstaller.download(info.apkUrl) { d, t -> _state.value = UpdateState.Downloading(info, d, if (t > 0) t else info.sizeBytes) }
                lastApk = apk; lastInfo = info; fallbackTried = false
                savedAt = c.apkInstaller.saveToDownloads(apk, "Sutrapix-" + info.version + ".apk")
                if (c.apkInstaller.signedDifferently(apk)) { _state.value = UpdateState.NeedsReinstall(info, savedAt ?: "Downloads/Sutrapix"); return@launch }
                _state.value = UpdateState.Installing(info)
                if (c.apkInstaller.preferSystemScreen()) { fallbackTried = true; _launch.tryEmit(c.apkInstaller.installPackageIntent(apk)) }
                else try { c.apkInstaller.installSession(apk) } catch (e: Exception) { fallbackTried = true; _launch.tryEmit(c.apkInstaller.installPackageIntent(apk)) }
            } catch (e: CancellationException) {
                _state.value = UpdateState.Available(info); throw e
            } catch (e: Exception) {
                _state.value = UpdateState.Failed("The download failed: " + (e.message ?: "unknown error").take(80))
            }
        }
    }

    private var waitingForPermission: UpdateInfo? = null

    fun openPermissionScreen() {
        (_state.value as? UpdateState.NeedsPermission)?.let { waitingForPermission = it.info }
        _launch.tryEmit(c.apkInstaller.permissionIntent()); _state.value = UpdateState.Idle
    }

    private var leftForInstaller = false
    /** The app went to the background (installer opened). */
    fun appPaused() { if (_state.value is UpdateState.Installing) leftForInstaller = true }

    /** A successful update restarts the app, so coming back while still "Installing" means the install did not finish. */
    fun appResumed() {
        if (!leftForInstaller) return
        leftForInstaller = false
        if (_state.value !is UpdateState.Installing) return
        val where = savedAt ?: "Downloads/Sutrapix"
        _state.value = UpdateState.Failed(
            "The installer closed but the new version was not installed.\n\n" +
            "1. Open the Files app, go to " + where + " and tap the Sutrapix file.\n" +
            "2. If it says \"App not installed\" or \"conflicts with an existing package\": uninstall Sutrapix once (Settings > Apps > Sutrapix > Uninstall), then install that file. Your saved photos and PDFs in Downloads are not deleted.\n" +
            "3. If a \"scan\" or \"Play Protect\" screen appears, choose Install anyway.\n" +
            "4. Make sure the phone has at least 200 MB free storage.")
    }

    /** Called when the app returns to the front: if the person just allowed installs, carry on without another tap. */
    fun resumeAfterPermission() {
        val info = waitingForPermission ?: return
        if (c.apkInstaller.canInstall()) { waitingForPermission = null; install(info) }
    }

    fun uninstallNow() { _state.value = UpdateState.Idle; _launch.tryEmit(c.apkInstaller.uninstallIntent()) }

    fun cancel() { job?.cancel(); dismiss() }

    fun dismiss() { if (_state.value !is UpdateState.Downloading) _state.value = UpdateState.Idle }
}
