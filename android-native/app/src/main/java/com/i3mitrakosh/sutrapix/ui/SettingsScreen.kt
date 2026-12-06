package com.i3mitrakosh.sutrapix.ui

import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.i3mitrakosh.sutrapix.BuildConfig
import com.i3mitrakosh.sutrapix.domain.AppSettings
import com.i3mitrakosh.sutrapix.domain.NetMode
import com.i3mitrakosh.sutrapix.web.Engine

/** Full-screen native Settings. Every switch here is written straight into the engine, so it takes effect at once. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(
    settings: AppSettings,
    engine: Engine,
    onChange: (AppSettings) -> Unit,
    onCheckUpdates: () -> Unit,
    onBack: () -> Unit,
) {
    val ctx = LocalContext.current
    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Scaffold(
            containerColor = MaterialTheme.colorScheme.background,
            topBar = {
                TopAppBar(
                    title = { Text("Settings", fontWeight = FontWeight.Bold) },
                    navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back") } },
                    colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background),
                )
            },
        ) { padding ->
            LazyColumn(
                Modifier.fillMaxSize().padding(padding).navigationBarsPadding(),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                item {
                    Section("Connection", "Choose when Sutrapix may use the internet.") {
                        NetMode.entries.forEach { m ->
                            ChoiceRow(m.title, m.why, settings.mode == m.key) { onChange(settings.copy(mode = m.key)) }
                        }
                    }
                }
                item {
                    Section("Appearance") {
                        listOf("auto" to "Follow the phone", "light" to "Light", "dark" to "Dark").forEach { (k, label) ->
                            ChoiceRow(label, null, settings.theme == k) { onChange(settings.copy(theme = k)) }
                        }
                    }
                }
                item {
                    Section("Saving files", "Where finished images and PDFs go.") {
                        ChoiceRow("Downloads / Sutrapix", "Saved straight into your Downloads folder (Android 10 and newer).", settings.save == "folder") { onChange(settings.copy(save = "folder")) }
                        ChoiceRow("Ask every time", "Opens the share sheet: Drive, Files, WhatsApp, email.", settings.save == "ask") { onChange(settings.copy(save = "ask")) }
                    }
                }
                item {
                    Section("Privacy") {
                        SwitchRow("Anonymous usage stats", "Counts which tools are used so Sutrapix can improve. Your files and what you type are never sent.", settings.stats) { onChange(settings.copy(stats = it)) }
                        HorizontalDivider()
                        ActionRow(if (settings.user.isBlank()) "Sign in or create an account" else "Signed in as " + settings.user, "Your saved biodata and activity follow your account.") { engine.openAccount(); onBack() }
                    }
                }
                item {
                    Section("Storage and updates") {
                        ActionRow("Clear temporary files", "Frees space used by saved copies, old update downloads and the engine cache.") {
                            val n = engine.clearCaches()
                            Toast.makeText(ctx, if (n > 0) "Cleared " + n + " item(s)" else "Cache cleared", Toast.LENGTH_SHORT).show()
                        }
                        HorizontalDivider()
                        ActionRow("Check for updates", "Version " + BuildConfig.VERSION_NAME + ". Updates install inside the app.") { onCheckUpdates() }
                        HorizontalDivider()
                        ActionRow("Advanced settings", "Background remover model, shortcuts and more.") { engine.openSettings(); onBack() }
                    }
                }
                item {
                    Section("About") {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text("Sutrapix " + BuildConfig.VERSION_NAME, fontWeight = FontWeight.SemiBold)
                            Text("Designed and developed by I3 Mitrakosh Infotech Private Limited", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    Spacer(Modifier.height(24.dp))
                }
            }
        }
    }
}

@Composable
private fun Section(title: String, hint: String? = null, content: @Composable () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(title, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 4.dp))
        if (hint != null) Text(hint, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(horizontal = 4.dp))
        Card(
            Modifier.fillMaxWidth(),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f)),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.25f)),
        ) { Column { content() } }
    }
}

@Composable
private fun ChoiceRow(title: String, desc: String?, selected: Boolean, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().selectable(selected = selected, role = Role.RadioButton, onClick = onClick).padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        RadioButton(selected = selected, onClick = null)
        Column(Modifier.padding(start = 12.dp)) {
            Text(title, fontWeight = FontWeight.Medium)
            if (desc != null) Text(desc, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun SwitchRow(title: String, desc: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        Modifier.fillMaxWidth().toggleable(value = checked, role = Role.Switch, onValueChange = onChange).padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f).padding(end = 12.dp)) {
            Text(title, fontWeight = FontWeight.Medium)
            Text(desc, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Switch(checked = checked, onCheckedChange = null)
    }
}

@Composable
private fun ActionRow(title: String, desc: String, onClick: () -> Unit) {
    Column(Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 12.dp)) {
        Text(title, fontWeight = FontWeight.Medium)
        Text(desc, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
