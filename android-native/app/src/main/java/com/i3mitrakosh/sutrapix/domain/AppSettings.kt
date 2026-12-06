package com.i3mitrakosh.sutrapix.domain

import org.json.JSONObject

/** Switches shared with the web engine. The engine stores them; the native Settings screen mirrors and edits them. */
data class AppSettings(
    val mode: String = "auto",     // auto | online | offline
    val theme: String = "auto",    // auto | light | dark
    val save: String = "folder",   // folder (Downloads/Sutrapix) | ask (share sheet)
    val stats: Boolean = true,
    val user: String = "",
) {
    fun toJson(): String = JSONObject().put("mode", mode).put("theme", theme).put("save", save).put("stats", stats).toString()

    companion object {
        fun parse(json: String): AppSettings? = runCatching {
            val o = JSONObject(json)
            AppSettings(o.optString("mode", "auto"), o.optString("theme", "auto"), o.optString("save", "folder"), o.optBoolean("stats", true), o.optString("user", ""))
        }.getOrNull()
    }
}

/** The three connection modes, in the words shown to people. */
enum class NetMode(val key: String, val title: String, val why: String) {
    AUTO("auto", "Automatic", "Everything works on this phone. The internet is used only for update checks and anonymous usage stats."),
    ONLINE("online", "Online", "Also downloads the high-quality background-remover model the first time it is needed. It stays on the phone for offline use."),
    OFFLINE("offline", "Offline", "Nothing is sent or downloaded. Sutrapix uses only what is already on this phone.");

    companion object { fun of(k: String) = entries.firstOrNull { it.key == k } ?: AUTO }
}
