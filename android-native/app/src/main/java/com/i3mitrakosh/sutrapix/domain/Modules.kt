package com.i3mitrakosh.sutrapix.domain

/** One top-level area of Sutrapix. [id] is the section key understood by the bundled engine (window.pkGo). */
data class AppModule(
    val id: String,
    val title: String,
    val blurb: String,
    val badge: String,
)

object Modules {
    val all: List<AppModule> = listOf(
        AppModule("img", "Image tools", "Compress, resize, crop, convert, passport photos", "IM"),
        AppModule("cam", "Camera", "Take photos, then use them in any tool", "CM"),
        AppModule("pdf", "PDF tools", "Merge, split, compress, protect, convert", "PD"),
        AppModule("more", "Quick tools", "One-tap helpers for forms and exams", "QK"),
        AppModule("studio", "Image Studio", "Edit, retouch, collage and draw", "ST"),
        AppModule("bgs", "Background Studio", "Remove or replace backgrounds on device", "BG"),
        AppModule("bio", "Biodata Maker", "4,704 matrimonial biodata templates", "BM"),
        AppModule("suite", "PDF suite", "Sign, annotate, organise and convert documents", "PS"),
    )

    val default: AppModule = all.first()

    fun byId(id: String?): AppModule = all.firstOrNull { it.id == id } ?: default
}
