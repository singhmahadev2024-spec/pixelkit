package com.i3mitrakosh.sutrapix.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.unit.dp

/** Line icons for every module, drawn from path data so no extra icon library is needed. */
object SutraIcons {
    private val paths = mapOf(
        "home" to "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
        "img" to "M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 4M8 8.5a1 1 0 1 0 2 0a1 1 0 1 0-2 0",
        "pdf" to "M6 2h9l5 5v15H6zM14 2v6h6M9 14h6M9 18h6",
        "cam" to "M4 7h3l2-3h6l2 3h3v13H4zM8 13a4 4 0 1 0 8 0a4 4 0 1 0-8 0",
        "more" to "M13 2L4 14h7l-1 8 9-12h-7z",
        "studio" to "M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6",
        "bgs" to "M12 2l10 6-10 6L2 8zM2 14l10 6 10-6",
        "bio" to "M3 5h18v14H3zM7 11a2 2 0 1 0 4 0a2 2 0 1 0-4 0M5 17c.5-2 2-3 4-3s3.5 1 4 3M15 9h4M15 13h4",
        "suite" to "M4 4h12l4 4v12H4zM8 12h8M8 16h5",
    )
    private val cache = HashMap<String, ImageVector>()

    fun of(id: String): ImageVector = cache.getOrPut(id) {
        val d = paths[id] ?: paths.getValue("img")
        ImageVector.Builder(defaultWidth = 24.dp, defaultHeight = 24.dp, viewportWidth = 24f, viewportHeight = 24f).addPath(
            pathData = PathParser().parsePathString(d).toNodes(),
            stroke = SolidColor(Color.Black), strokeLineWidth = 2f,
            strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round,
        ).build()
    }
}
