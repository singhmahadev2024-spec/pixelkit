package com.i3mitrakosh.sutrapix.data

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import androidx.core.app.NotificationCompat

/** Receives the result of a PackageInstaller session: opens Android's own confirm screen, or reports why it failed. */
class InstallReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, -1)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                @Suppress("DEPRECATION")
                val confirm = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java) else intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                confirm?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)?.let { runCatching { context.startActivity(it) } }
            }
            PackageInstaller.STATUS_SUCCESS -> Unit
            else -> note(context, "Update was not installed", intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: ("Android reported code " + status))
        }
    }

    private fun note(c: Context, title: String, text: String) = runCatching {
        val nm = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(NotificationChannel("activity", "Activity", NotificationManager.IMPORTANCE_DEFAULT))
        nm.notify(7001, NotificationCompat.Builder(c, "activity").setSmallIcon(android.R.drawable.stat_notify_error).setContentTitle(title)
            .setContentText(text + " Try again from Settings > Check for updates.").setStyle(NotificationCompat.BigTextStyle().bigText(text + " Try again from Settings > Check for updates.")).setAutoCancel(true).build())
    }
}
