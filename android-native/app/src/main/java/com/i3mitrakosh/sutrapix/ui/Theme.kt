package com.i3mitrakosh.sutrapix.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

/** Brand palette taken from the website: tricolour green and saffron on warm paper. */
object Brand {
    val Green = Color(0xFF138808)
    val GreenDeep = Color(0xFF0E5F07)
    val Saffron = Color(0xFFFF9933)
    val Paper = Color(0xFFFCF7EC)
    val Ink = Color(0xFF1A2A1B)
}

private val Light = lightColorScheme(
    primary = Brand.Green, onPrimary = Color.White,
    primaryContainer = Color(0xFFD7EFCF), onPrimaryContainer = Brand.GreenDeep,
    secondary = Color(0xFFB45F06), onSecondary = Color.White,
    secondaryContainer = Color(0xFFFFE1BF), onSecondaryContainer = Color(0xFF4A2800),
    background = Brand.Paper, onBackground = Brand.Ink,
    surface = Brand.Paper, onSurface = Brand.Ink,
    surfaceVariant = Color(0xFFEFE8D6), onSurfaceVariant = Color(0xFF4B574B),
    outline = Color(0xFF8A9488),
)

private val Dark = darkColorScheme(
    primary = Color(0xFF7FD36F), onPrimary = Color(0xFF0A3A04),
    primaryContainer = Color(0xFF14530B), onPrimaryContainer = Color(0xFFD7EFCF),
    secondary = Color(0xFFFFB873), onSecondary = Color(0xFF4A2800),
    secondaryContainer = Color(0xFF6B3A00), onSecondaryContainer = Color(0xFFFFE1BF),
    background = Color(0xFF0A160E), onBackground = Color(0xFFE6EEE2),
    surface = Color(0xFF0A160E), onSurface = Color(0xFFE6EEE2),
    surfaceVariant = Color(0xFF1C2A20), onSurfaceVariant = Color(0xFFB9C4B5),
    outline = Color(0xFF7A8576),
)

@Composable
fun SutrapixTheme(dark: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = if (dark) Dark else Light, content = content)
}
