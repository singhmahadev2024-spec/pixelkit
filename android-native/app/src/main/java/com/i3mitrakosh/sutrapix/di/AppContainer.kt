package com.i3mitrakosh.sutrapix.di

import android.content.Context
import com.i3mitrakosh.sutrapix.BuildConfig
import com.i3mitrakosh.sutrapix.data.ApkInstaller
import com.i3mitrakosh.sutrapix.data.Connectivity
import com.i3mitrakosh.sutrapix.data.Prefs
import com.i3mitrakosh.sutrapix.data.UpdateRepository

/** Hand-wired dependency container: one place that knows how the app's parts fit together. */
class AppContainer(context: Context) {
    private val app = context.applicationContext
    val prefs by lazy { Prefs(app) }
    val connectivity by lazy { Connectivity(app) }
    val updateRepository by lazy { UpdateRepository(BuildConfig.GITHUB_REPO) }
    val apkInstaller by lazy { ApkInstaller(app) }
}
