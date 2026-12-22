package com.i3mitrakosh.sutrapix.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.i3mitrakosh.sutrapix.domain.UpdateInfo
import com.i3mitrakosh.sutrapix.domain.UpdateState
import java.util.Locale

/** One dialog that walks through every stage of an update. */
@Composable
fun UpdateDialog(
    state: UpdateState,
    onUpdate: (UpdateInfo) -> Unit,
    onLater: () -> Unit,
    onCancel: () -> Unit,
    onPermission: () -> Unit,
    onCheckAnyway: () -> Unit,
    onUninstall: () -> Unit = {},
) {
    when (state) {
        UpdateState.Idle -> Unit
        UpdateState.Checking -> AlertDialog(
            onDismissRequest = {}, confirmButton = {}, title = { Text("Checking for updates") },
            text = { Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) { CircularProgressIndicator(Modifier.size(28.dp), strokeWidth = 3.dp); Text("Looking for a newer version…") } },
        )
        is UpdateState.UpToDate -> AlertDialog(
            onDismissRequest = onLater, confirmButton = { TextButton(onClick = onLater) { Text("OK") } },
            title = { Text("You are up to date") }, text = { Text("Sutrapix " + state.version + " is the newest version.") },
        )
        is UpdateState.Available -> AlertDialog(
            onDismissRequest = onLater,
            confirmButton = { TextButton(onClick = { onUpdate(state.info) }) { Text("Update now") } },
            dismissButton = { TextButton(onClick = onLater) { Text("Later") } },
            title = { Text("Sutrapix " + state.info.version + " is available") },
            text = {
                Column(Modifier.heightIn(max = 280.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (state.info.sizeBytes > 0) Text("Download size: " + mb(state.info.sizeBytes), style = MaterialTheme.typography.bodySmall)
                    if (state.info.notes.isNotBlank()) Text(state.info.notes) else Text("Improvements and fixes.")
                    Text("The update downloads here and installs over this app. Your settings stay.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            },
        )
        is UpdateState.Downloading -> AlertDialog(
            onDismissRequest = {}, confirmButton = {},
            dismissButton = { TextButton(onClick = onCancel) { Text("Cancel") } },
            title = { Text("Downloading " + state.info.version) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (state.total > 0) LinearProgressIndicator(progress = { (state.done.toFloat() / state.total).coerceIn(0f, 1f) }, modifier = Modifier.fillMaxWidth())
                    else LinearProgressIndicator(Modifier.fillMaxWidth())
                    Text(if (state.total > 0) mb(state.done) + " of " + mb(state.total) else mb(state.done), style = MaterialTheme.typography.bodySmall)
                }
            },
        )
        is UpdateState.Installing -> AlertDialog(
            onDismissRequest = onLater, confirmButton = {}, dismissButton = { TextButton(onClick = onLater) { Text("Close") } },
            title = { Text("Installing " + state.info.version) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    LinearProgressIndicator(Modifier.fillMaxWidth())
                    Text("Android will ask you to confirm. Tap Install on that screen. If nothing appears, pull down your notifications.", style = MaterialTheme.typography.bodySmall)
                }
            },
        )
        is UpdateState.NeedsPermission -> AlertDialog(
            onDismissRequest = onLater,
            confirmButton = { TextButton(onClick = onPermission) { Text("Open settings") } },
            dismissButton = { TextButton(onClick = onLater) { Text("Not now") } },
            title = { Text("Allow installing updates") },
            text = { Text("Android needs your permission before Sutrapix can install its own updates. Turn on \"Allow from this source\", come back, and tap Update now again.") },
        )
        is UpdateState.NeedsReinstall -> AlertDialog(
            onDismissRequest = onLater,
            confirmButton = { TextButton(onClick = onUninstall) { Text("Uninstall now") } },
            dismissButton = { TextButton(onClick = onLater) { Text("Later") } },
            title = { Text("One-time reinstall needed") },
            text = { Text("This phone has an older Sutrapix that was signed with a different key, so Android cannot update it in place.\n\n1. Tap Uninstall now and confirm. Your saved photos and PDFs in Downloads stay.\n2. Open the Files app, go to " + state.savedAt + " and tap the new Sutrapix file to install it.\n\nFuture updates will then install normally.") },
        )
        UpdateState.OfflineModeBlocked -> AlertDialog(
            onDismissRequest = onLater,
            confirmButton = { TextButton(onClick = onCheckAnyway) { Text("Check once") } },
            dismissButton = { TextButton(onClick = onLater) { Text("Cancel") } },
            title = { Text("Offline mode is on") },
            text = { Text("Sutrapix is set to use no internet. Do you want to check for an update just this once? Your mode stays Offline.") },
        )
        is UpdateState.Failed -> AlertDialog(
            onDismissRequest = onLater, confirmButton = { TextButton(onClick = onLater) { Text("OK") } },
            title = { Text("Update did not work") }, text = { Text(state.message) },
        )
    }
}

private fun mb(b: Long): String = String.format(Locale.US, "%.1f MB", b / 1048576.0)
