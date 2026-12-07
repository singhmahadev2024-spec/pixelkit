package com.i3mitrakosh.sutrapix.data

import android.content.Context
import com.i3mitrakosh.sutrapix.domain.Modules

/** Tiny wrapper over SharedPreferences: remembers the last opened module. */
class Prefs(context: Context) {
    private val sp = context.getSharedPreferences("sutrapix", Context.MODE_PRIVATE)

    var lastModule: String
        get() = sp.getString("module", Modules.default.id) ?: Modules.default.id
        set(v) { sp.edit().putString("module", v).apply() }

    /** When the last update check finished (epoch millis); automatic checks run at most about once a day. */
    var lastUpdateCheck: Long
        get() = sp.getLong("update_check", 0L)
        set(v) { sp.edit().putLong("update_check", v).apply() }
}
