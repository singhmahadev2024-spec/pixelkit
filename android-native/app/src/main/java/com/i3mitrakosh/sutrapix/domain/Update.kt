package com.i3mitrakosh.sutrapix.domain

/** A published release that is newer than the installed app. */
data class UpdateInfo(val version: String, val notes: String, val apkUrl: String, val sizeBytes: Long)

/** Everything the update dialog can be showing. */
sealed interface UpdateState {
    data object Idle : UpdateState
    data object Checking : UpdateState
    data class UpToDate(val version: String) : UpdateState
    data class Available(val info: UpdateInfo) : UpdateState
    data class Downloading(val info: UpdateInfo, val done: Long, val total: Long) : UpdateState
    data class NeedsPermission(val info: UpdateInfo) : UpdateState
    data class Installing(val info: UpdateInfo) : UpdateState
    /** The installed app was signed with a different key than the update, so Android refuses to update it in place. */
    data class NeedsReinstall(val info: UpdateInfo, val savedAt: String) : UpdateState
    data object OfflineModeBlocked : UpdateState
    data class Failed(val message: String) : UpdateState
}

/** Version-number comparison, kept free of Android classes so it can be unit-tested on a plain JVM. */
object Versions {
    fun parse(v: String): List<Int> =
        v.trim().removePrefix("v").removePrefix("V").split('.', '-', '+').take(3).map { it.toIntOrNull() ?: 0 }

    fun isNewer(remote: String, local: String): Boolean {
        val a = parse(remote); val b = parse(local)
        for (i in 0 until 3) {
            val x = a.getOrElse(i) { 0 }; val y = b.getOrElse(i) { 0 }
            if (x != y) return x > y
        }
        return false
    }
}
