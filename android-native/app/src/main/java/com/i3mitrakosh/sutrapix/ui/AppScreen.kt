package com.i3mitrakosh.sutrapix.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.ime
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.AssistChip
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationDrawerItem
import androidx.compose.material3.NavigationDrawerItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.runtime.collectAsState
import android.view.ViewGroup
import com.i3mitrakosh.sutrapix.BuildConfig
import com.i3mitrakosh.sutrapix.domain.AppModule
import com.i3mitrakosh.sutrapix.domain.AppSettings
import com.i3mitrakosh.sutrapix.domain.NetMode
import com.i3mitrakosh.sutrapix.domain.Modules
import com.i3mitrakosh.sutrapix.web.Engine
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AppScreen(vm: MainViewModel, updates: UpdateViewModel, engine: Engine, onRetry: () -> Unit, onExit: () -> Unit) {
    val state by vm.state.collectAsState()
    val update by updates.state.collectAsState()
    val checkNow = { updates.check(manual = true, offlineMode = state.settings.mode == "offline") }
    val drawer = rememberDrawerState(DrawerValue.Closed)
    val scope = rememberCoroutineScope()

    // Tell the engine which module to show whenever it becomes ready or the user picks another one.
    LaunchedEffect(state.navSeq, state.ready) {
        if (!state.ready) return@LaunchedEffect
        val tool = state.pendingTool
        if (tool != null) { engine.openTool(state.module.id, tool); vm.clearPending() } else engine.go(state.module.id)
    }
    // One side menu: when it opens inside a module, ask the engine what that module offers (tools or Biodata categories).
    LaunchedEffect(drawer.currentValue, state.module.id, state.home) {
        if (drawer.currentValue == DrawerValue.Open && !state.home) engine.readMenu { vm.setMenu(it) }
    }

    BackHandler {
        if (state.showSettings) vm.showSettings(false)
        else if (drawer.isOpen) scope.launch { drawer.close() }
        else if (state.home) onExit()
        else engine.back()
    }
    val openSettings = { engine.readSettings { vm.setSettings(it) }; vm.showSettings(true) }
    val change = { s: AppSettings -> vm.setSettings(s); engine.applySettings(s) }

    ModalNavigationDrawer(
        drawerState = drawer,
        gesturesEnabled = drawer.isOpen || true,
        drawerContent = {
            ModalDrawerSheet {
                DrawerHeader()
                Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState())) {
                    NavigationDrawerItem(
                        icon = { Icon(Icons.Default.Home, contentDescription = null) },
                        label = { Text("Home", fontWeight = FontWeight.SemiBold) },
                        selected = state.home,
                        onClick = { vm.goHome(); scope.launch { drawer.close() } },
                        modifier = Modifier.padding(NavigationDrawerItemDefaults.ItemPadding),
                    )
                    Modules.all.forEach { m ->
                        NavigationDrawerItem(
                            icon = { Badge(m) },
                            label = {
                                Column {
                                    Text(m.title, fontWeight = FontWeight.SemiBold)
                                    Text(m.blurb, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            },
                            selected = !state.home && m.id == state.module.id,
                            onClick = { vm.select(m); scope.launch { drawer.close() } },
                            modifier = Modifier.padding(NavigationDrawerItemDefaults.ItemPadding),
                        )
                    }
                    val menu = state.menu
                    if (!state.home && menu != null && menu.section == state.module.id) {
                        HorizontalDivider(Modifier.padding(vertical = 8.dp, horizontal = 16.dp))
                        Text(
                            if (menu.kind == "bio") "Biodata categories" else state.module.title,
                            style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(horizontal = 28.dp, vertical = 6.dp),
                        )
                        if (menu.kind == "tools") {
                            NavigationDrawerItem(
                                label = { Text("All " + state.module.title.lowercase()) },
                                selected = menu.groups.none { g -> g.items.any { it.selected } },
                                onClick = { engine.pickMenu(menu.kind, ""); scope.launch { drawer.close() } },
                                modifier = Modifier.padding(NavigationDrawerItemDefaults.ItemPadding),
                            )
                        }
                        menu.groups.forEach { g ->
                            Text(g.title, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(start = 28.dp, top = 10.dp, bottom = 2.dp))
                            g.items.forEach { it ->
                                NavigationDrawerItem(
                                    label = { Text(it.label, maxLines = 2) },
                                    badge = { if (it.count >= 0) Text(it.count.toString()) },
                                    selected = it.selected,
                                    onClick = { engine.pickMenu(menu.kind, it.id); scope.launch { drawer.close() } },
                                    modifier = Modifier.padding(NavigationDrawerItemDefaults.ItemPadding),
                                )
                            }
                        }
                    }
                    HorizontalDivider(Modifier.padding(vertical = 8.dp, horizontal = 16.dp))
                    DrawerAction("Sign in / account", Icons.Default.Person) { scope.launch { drawer.close() }; engine.openAccount() }
                    DrawerAction("Settings", Icons.Default.Settings) { scope.launch { drawer.close() }; openSettings() }
                    DrawerAction("Check for updates", Icons.Default.Refresh) { scope.launch { drawer.close() }; checkNow() }
                    DrawerAction("About Sutrapix", Icons.Default.Info) { scope.launch { drawer.close() }; vm.showAbout(true) }
                }
            }
        },
    ) {
        val imeUp = WindowInsets.ime.getBottom(LocalDensity.current) > 0
        Scaffold(
            containerColor = MaterialTheme.colorScheme.background,
            bottomBar = {
                if (!state.fullscreen && !imeUp) {
                    NavigationBar {
                        NavigationBarItem(
                            selected = state.home, onClick = { vm.goHome() }, label = { Text("Home") },
                            icon = { Icon(Icons.Default.Home, contentDescription = null) },
                        )
                        listOf("img" to "Images", "pdf" to "PDF", "bio" to "Biodata").forEach { (id, label) ->
                            val m = Modules.byId(id)
                            NavigationBarItem(
                                selected = !state.home && state.module.id == id, onClick = { vm.select(m) }, label = { Text(label) },
                                icon = { Text(m.badge, fontSize = 12.sp, fontWeight = FontWeight.Bold) },
                            )
                        }
                        NavigationBarItem(
                            selected = false, onClick = { scope.launch { drawer.open() } }, label = { Text("More") },
                            icon = { Icon(Icons.Default.Menu, contentDescription = null) },
                        )
                    }
                }
            },
            topBar = {
                if (!state.fullscreen) TopAppBar(
                    title = {
                        Column {
                            Text(if (state.home) "Sutrapix" else state.module.title, fontWeight = FontWeight.Bold, fontSize = 17.sp, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
                            Text(if (state.home) "Image and PDF toolkit" else state.module.blurb, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
                        }
                    },
                    navigationIcon = {
                        IconButton(onClick = { scope.launch { drawer.open() } }) { Icon(Icons.Default.Menu, contentDescription = "Open menu") }
                    },
                    actions = {
                        ConnectionChip(NetMode.of(state.settings.mode)) { change(state.settings.copy(mode = it.key)) }
                        IconButton(onClick = openSettings) { Icon(Icons.Default.Settings, contentDescription = "Settings") }
                    },
                    colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background),
                )
            },
        ) { padding ->
            Box(Modifier.padding(padding).fillMaxSize().imePadding()) {
                AndroidView(
                    modifier = Modifier.fillMaxSize(),
                    factory = { ctx ->
                        engine.webView.also { v -> (v.parent as? ViewGroup)?.removeView(v) }
                    },
                )
                if (state.home) HomeScreen(
                    last = vm.lastModule,
                    online = state.settings.mode != "offline",
                    onModule = { vm.select(it) },
                    onTool = { m, t -> vm.openTool(m, t) },
                    onCheckUpdates = checkNow,
                )
                if (!state.ready && state.error == null) LinearProgressIndicator(Modifier.fillMaxWidth().align(Alignment.TopCenter))
                state.error?.let { ErrorPanel(it, onRetry = { vm.onRetry(); onRetry() }) }
            }
        }
    }

    if (state.showSettings) SettingsScreen(settings = state.settings, engine = engine, onChange = change, onCheckUpdates = { vm.showSettings(false); checkNow() }, onBack = { vm.showSettings(false) })
    UpdateDialog(
        state = update,
        onUpdate = updates::install,
        onLater = updates::dismiss,
        onCancel = updates::cancel,
        onPermission = updates::openPermissionScreen,
        onCheckAnyway = { updates.check(manual = true, offlineMode = true, force = true) },
    )
    if (state.showAbout) AboutDialog(onDismiss = { vm.showAbout(false) })
}

/** The Online / Automatic / Offline switch, always one tap away in the top bar. */
@Composable
private fun ConnectionChip(mode: NetMode, onPick: (NetMode) -> Unit) {
    var open by remember { mutableStateOf(false) }
    val dot = when (mode) { NetMode.ONLINE -> Brand.Green; NetMode.AUTO -> Brand.Saffron; NetMode.OFFLINE -> MaterialTheme.colorScheme.outline }
    Box {
        AssistChip(
            onClick = { open = true },
            label = { Text(mode.title, fontWeight = FontWeight.SemiBold) },
            leadingIcon = { Box(Modifier.size(10.dp).background(dot, CircleShape)) },
            modifier = Modifier.padding(end = 4.dp),
        )
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            NetMode.entries.forEach { m ->
                DropdownMenuItem(
                    text = { Column { Text(m.title, fontWeight = if (m == mode) FontWeight.Bold else FontWeight.Normal); Text(if (m == NetMode.AUTO) "Works offline, updates when online" else if (m == NetMode.ONLINE) "Can download extra models" else "No internet use at all", style = MaterialTheme.typography.bodySmall) } },
                    onClick = { open = false; onPick(m) },
                )
            }
        }
    }
}

@Composable
private fun DrawerHeader() {
    Column(
        Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.primaryContainer).padding(horizontal = 20.dp, vertical = 24.dp),
    ) {
        Text("Sutrapix", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onPrimaryContainer)
        Spacer(Modifier.height(4.dp))
        Text("Image and PDF toolkit that works offline", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onPrimaryContainer)
    }
    Spacer(Modifier.height(8.dp))
}

@Composable
private fun Badge(m: AppModule) {
    Box(Modifier.size(34.dp).background(MaterialTheme.colorScheme.secondaryContainer, CircleShape), contentAlignment = Alignment.Center) {
        Text(m.badge, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSecondaryContainer)
    }
}

@Composable
private fun DrawerAction(label: String, icon: androidx.compose.ui.graphics.vector.ImageVector, onClick: () -> Unit) {
    NavigationDrawerItem(
        icon = { Icon(icon, contentDescription = null) },
        label = { Text(label) },
        selected = false,
        onClick = onClick,
        modifier = Modifier.padding(NavigationDrawerItemDefaults.ItemPadding),
    )
}

@Composable
private fun ErrorPanel(message: String, onRetry: () -> Unit) {
    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background), contentAlignment = Alignment.Center) {
        Column(Modifier.padding(32.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Sutrapix could not start", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            Text(message, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Button(onClick = onRetry) { Text("Try again") }
        }
    }
}

@Composable
private fun AboutDialog(onDismiss: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        confirmButton = { TextButton(onClick = onDismiss) { Text("Close") } },
        title = { Text("Sutrapix " + BuildConfig.VERSION_NAME) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Every tool runs on your phone. Your files are not uploaded.")
                Text("Designed and developed by I3 Mitrakosh Infotech Private Limited")
            }
        },
    )
}
