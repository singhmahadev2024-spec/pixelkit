package com.i3mitrakosh.sutrapix.data

import com.i3mitrakosh.sutrapix.domain.UpdateInfo
import com.i3mitrakosh.sutrapix.domain.Versions
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** Reads the latest published release from GitHub. Returns null when the installed app is already current. */
class UpdateRepository(private val repo: String) {

    suspend fun newerThan(installed: String): UpdateInfo? = withContext(Dispatchers.IO) {
        val c = URL("https://api.github.com/repos/$repo/releases/latest").openConnection() as HttpURLConnection
        try {
            c.connectTimeout = 12_000; c.readTimeout = 15_000
            c.setRequestProperty("Accept", "application/vnd.github+json")
            c.setRequestProperty("User-Agent", "Sutrapix-Android")
            if (c.responseCode != 200) throw IllegalStateException("GitHub answered " + c.responseCode)
            val o = JSONObject(c.inputStream.bufferedReader().use { it.readText() })
            val tag = o.optString("tag_name")
            if (!Versions.isNewer(tag, installed)) return@withContext null
            val assets = o.optJSONArray("assets") ?: return@withContext null
            var url = ""; var size = 0L
            for (i in 0 until assets.length()) {
                val a = assets.getJSONObject(i)
                if (a.optString("name").endsWith(".apk", ignoreCase = true)) { url = a.optString("browser_download_url"); size = a.optLong("size"); break }
            }
            if (url.isEmpty()) return@withContext null
            UpdateInfo(tag.removePrefix("v"), o.optString("body").trim().take(500), url, size)
        } finally {
            c.disconnect()
        }
    }
}
