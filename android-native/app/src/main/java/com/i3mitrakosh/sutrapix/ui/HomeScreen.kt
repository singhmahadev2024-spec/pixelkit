package com.i3mitrakosh.sutrapix.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.i3mitrakosh.sutrapix.domain.AppModule
import com.i3mitrakosh.sutrapix.domain.Modules

/** A tool that can be opened straight from Home. */
private data class Shortcut(val module: String, val toolId: String, val title: String)

private val SHORTCUTS = listOf(
    Shortcut("img", "compress", "Compress to KB"),
    Shortcut("img", "resize", "Resize photo"),
    Shortcut("img", "passport", "Passport photo"),
    Shortcut("pdf", "p-ocr", "OCR a PDF"),
    Shortcut("pdf", "p-protect", "Protect a PDF"),
)

/**
 * The first screen: every module as a card, a way back to what was open last, and the
 * most used tools. Everything runs on the device, which the footer says plainly.
 */
@Composable
fun HomeScreen(
    last: AppModule,
    online: Boolean,
    onModule: (AppModule) -> Unit,
    onTool: (AppModule, String) -> Unit,
    onCheckUpdates: () -> Unit,
) {
    Column(
        Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Spacer(Modifier.height(4.dp))
        Text("What do you want to do?", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)

        Card(
            modifier = Modifier.fillMaxWidth().clickable { onModule(last) },
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer),
            shape = RoundedCornerShape(20.dp),
        ) {
            Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                ModuleBadge(last, 44)
                Column(Modifier.weight(1f)) {
                    Text("Continue in " + last.title, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onPrimaryContainer)
                    Text(last.blurb, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onPrimaryContainer)
                }
            }
        }

        SectionTitle("Quick start")
        FlowChips(SHORTCUTS.map { it.title }) { i -> val s = SHORTCUTS[i]; onTool(Modules.byId(s.module), s.toolId) }

        SectionTitle("All tools")
        Modules.all.chunked(2).forEach { pair ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                pair.forEach { m -> ModuleCard(m, Modifier.weight(1f)) { onModule(m) } }
                if (pair.size == 1) Spacer(Modifier.weight(1f))
            }
        }

        Card(
            modifier = Modifier.fillMaxWidth(),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
            shape = RoundedCornerShape(20.dp),
        ) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Box(Modifier.size(10.dp).background(if (online) Brand.Green else MaterialTheme.colorScheme.outline, CircleShape))
                    Text(if (online) "Online. Everything still runs on your phone." else "Offline. Everything still works.", fontWeight = FontWeight.SemiBold)
                }
                Text("Your photos and documents are processed on this device and are not uploaded.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                AssistChip(onClick = onCheckUpdates, label = { Text("Check for updates") })
            }
        }
        Text("Designed and developed by I3 Mitrakosh Infotech Private Limited", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(bottom = 16.dp))
    }
}


@Composable
private fun SectionTitle(text: String) = Text(text, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)

/** Chips that wrap onto new lines instead of scrolling sideways. */
@Composable
private fun FlowChips(labels: List<String>, onClick: (Int) -> Unit) {
    val rows = labels.indices.chunked(2)
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        rows.forEach { r ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                r.forEach { i -> AssistChip(onClick = { onClick(i) }, label = { Text(labels[i]) }) }
            }
        }
    }
}

@Composable
private fun ModuleCard(m: AppModule, modifier: Modifier, onClick: () -> Unit) {
    Card(
        modifier = modifier.clickable(onClick = onClick),
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
    ) {
        Column(Modifier.padding(14.dp).height(112.dp), verticalArrangement = Arrangement.SpaceBetween) {
            ModuleBadge(m, 38)
            Column {
                Text(m.title, fontWeight = FontWeight.SemiBold, maxLines = 1)
                Text(m.blurb, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2)
            }
        }
    }
}

@Composable
fun ModuleBadge(m: AppModule, size: Int) {
    Box(Modifier.size(size.dp).background(MaterialTheme.colorScheme.secondaryContainer, CircleShape), contentAlignment = Alignment.Center) {
        Icon(SutraIcons.of(m.id), contentDescription = null, modifier = Modifier.size((size * 0.55f).dp), tint = MaterialTheme.colorScheme.onSecondaryContainer)
    }
}
