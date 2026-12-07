package com.i3mitrakosh.sutrapix.domain

import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener

/** One tappable entry of the side menu. [count] is -1 when the entry has no number to show. */
data class MenuItem(val id: String, val label: String, val count: Int, val selected: Boolean)

data class MenuGroup(val title: String, val items: List<MenuItem>)

/** What the engine offers inside the current module: tools for most modules, categories for Biodata. */
data class MenuData(val section: String, val kind: String, val groups: List<MenuGroup>) {
    companion object {
        /** [raw] is what WebView.evaluateJavascript returns: a JSON string literal that itself holds JSON. */
        fun parse(raw: String?): MenuData? {
            if (raw.isNullOrBlank() || raw == "null") return null
            val text = JSONTokener(raw).nextValue() as? String ?: return null
            if (text.isBlank()) return null
            val o = JSONObject(text)
            val gs = o.getJSONArray("groups")
            val groups = (0 until gs.length()).map { gi ->
                val g = gs.getJSONObject(gi)
                val its: JSONArray = g.getJSONArray("items")
                MenuGroup(
                    g.getString("title"),
                    (0 until its.length()).map { ii ->
                        val it = its.getJSONObject(ii)
                        MenuItem(it.get("id").toString(), it.getString("label"), it.optInt("count", -1), it.optBoolean("on", false))
                    },
                )
            }
            return MenuData(o.getString("section"), o.getString("kind"), groups)
        }
    }
}
