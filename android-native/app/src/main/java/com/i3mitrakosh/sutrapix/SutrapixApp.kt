package com.i3mitrakosh.sutrapix

import android.app.Application
import com.i3mitrakosh.sutrapix.di.AppContainer

/** Process-wide entry point; owns the dependency container. */
class SutrapixApp : Application() {
    val container: AppContainer by lazy { AppContainer(this) }
}
