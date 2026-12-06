package com.i3mitrakosh.sutrapix.core

import android.content.Context

/** Tiny wrapper over SharedPreferences: remembers the last opened module. */
class Prefs(context: Context) {
    private val sp = context.getSharedPreferences("sutrapix", Context.MODE_PRIVATE)

    var lastModule: String
        get() = sp.getString("module", Modules.default.id) ?: Modules.default.id
        set(v) { sp.edit().putString("module", v).apply() }
}
