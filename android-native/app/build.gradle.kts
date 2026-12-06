import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Version comes from the repo's package.json so the website, desktop and Android builds always agree.
val pkgJson = file("../../package.json").readText()
val appVersion = Regex("\"version\"\\s*:\\s*\"([^\"]+)\"").find(pkgJson)!!.groupValues[1]
val (vMajor, vMinor, vPatch) = appVersion.split(".").map { it.toIntOrNull() ?: 0 }.let { Triple(it[0], it[1], it.getOrElse(2) { 0 }) }

android {
    namespace = "com.i3mitrakosh.sutrapix"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.i3mitrakosh.sutrapix"      // same id as the earlier builds, so this installs as an update
        minSdk = 24
        targetSdk = 34
        versionCode = vMajor * 10000 + vMinor * 100 + vPatch
        versionName = appVersion
    }

    signingConfigs {
        create("sutrapix") {
            storeFile = file("../../tools/sutrapix-debug.keystore")   // fixed key: updates install over older versions
            storePassword = "sutrapix"
            keyAlias = "sutrapix"
            keyPassword = "sutrapix"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            isShrinkResources = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.getByName("sutrapix")
        }
        debug { signingConfig = signingConfigs.getByName("sutrapix") }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    buildFeatures { compose = true; buildConfig = true }
    composeOptions { kotlinCompilerExtensionVersion = "1.5.14" }
    androidResources { noCompress += listOf("onnx", "wasm") }
    packaging { resources.excludes += "/META-INF/{AL2.0,LGPL2.1}" }

    sourceSets.getByName("main") {
        res.srcDir("../../android-res")                                   // launcher icons and brand colours
        assets.srcDir(layout.buildDirectory.dir("generated/web"))          // the bundled Sutrapix engine (../www)
    }
}

// Copy the web engine into the APK. It is the same code the website and desktop app run, so every tool behaves identically.
val syncWeb = tasks.register<Copy>("syncWeb") {
    from(file("../../www")) { exclude("**/*.map") }
    into(layout.buildDirectory.dir("generated/web/www"))
}
tasks.matching { it.name.startsWith("merge") && it.name.endsWith("Assets") }.configureEach { dependsOn(syncWeb) }
tasks.matching { it.name.startsWith("lintVital") || it.name.startsWith("generate") && it.name.endsWith("LintReportModel") }.configureEach { dependsOn(syncWeb) }

dependencies {
    implementation(platform("androidx.compose:compose-bom:2024.06.00"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-core")
    implementation("androidx.activity:activity-compose:1.9.1")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.4")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.4")
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.webkit:webkit:1.11.0")
    debugImplementation("androidx.compose.ui:ui-tooling")
}
