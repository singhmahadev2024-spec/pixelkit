package com.i3mitrakosh.sutrapix.data

import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.flow.MutableSharedFlow

/** Result of the last install attempt, so the app can show it inside itself. null = fine, text = what went wrong. */
object InstallEvents {
    val results = MutableSharedFlow<Pair<Int, String?>>(replay = 0, extraBufferCapacity = 4, onBufferOverflow = BufferOverflow.DROP_OLDEST)
}
