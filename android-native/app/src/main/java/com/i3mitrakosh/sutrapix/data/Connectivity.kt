package com.i3mitrakosh.sutrapix.data

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities

/** Asks Android whether there is a working internet connection right now (not what the web page believes). */
class Connectivity(private val context: Context) {
    fun isOnline(): Boolean {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return true
        val caps = cm.getNetworkCapabilities(cm.activeNetwork ?: return false) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }
}
