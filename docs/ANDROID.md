# Sutrapix for Android (phone + tablet)

Sutrapix Android is a **Capacitor** app: a native Android shell (WebView host, plugins, manifest, icons) around the same offline web app used on the website and desktop. The tools run fully offline on the device.

## Layers

| Layer | Files | Rule |
|---|---|---|
| UI shell | `www/shell.js`, `shell.css`, `preview.js` | Phone: bottom navigation, bottom-sheet dialogs, safe-area insets. Tablet (`data-form=tablet`): wide layout, status bar. No Android calls here. |
| Domain (tools) | `pdftools.js`, `converters.js`, `pdfplus.js`, `suite.js`, `quick.js`, `crypto.js`, `editor.js`, `app.js` | Pure `(files, options) -> results`. Offline. Never touches the platform. |
| Platform layer | `www/platform.js` | The only place that knows about Android: save, folder, back button, status bar, splash, haptics. Same interface as desktop/web. |
| Native shell | `capacitor.config.json`, `android/` (generated), `android-res/`, `tools/android-setup.js` | Plugins: Filesystem, Share, App, StatusBar, SplashScreen, Haptics. Adaptive icon, manifest hardening, versioning. |
| Remote (optional) | `track.js`, `config.js` | Anonymous stats to your server when `config.js` has an `api` address. Empty = fully offline. |

## What makes it behave like an Android app
* Hardware **Back button**: closes a dialog or preview, then goes from a tool back to the tool list, and only then exits.
* **Bottom navigation** (Images, PDF, Quick, Suite, Settings) on phones, sheet-style dialogs, 44 px touch targets, no text-selection or pull-to-refresh glitches.
* **Safe areas** (notch, gesture bar), status-bar colour that follows light/dark theme, splash screen, haptic tap on save.
* **Preview** for every result (image zoom, PDF pages) before saving.
* **Save location**: *Documents/Sutrapix* (Settings) or the **share sheet** (Save to Files, Drive, WhatsApp...). If Android refuses direct folder access on a device, Sutrapix automatically falls back to the share sheet, so a file is never lost.
* Adaptive launcher icon, `allowBackup=false`, no cleartext traffic, keyboard resizes the page.

## Build
```bash
npm install
npm run android:add        # cap add android + node tools/android-setup.js + cap sync
cd android && ./gradlew assembleDebug      # APK: app/build/outputs/apk/debug/
```
CI (`.github/workflows/build.yml`) does the same on every run and uploads the APK. Set the GitHub secret `PK_API` to your live server so the app reports to your admin panel.

### Release for Google Play
1. Create an upload key: `keytool -genkey -v -keystore sutrapix.jks -alias sutrapix -keyalg RSA -keysize 2048 -validity 10000`.
2. Add signing config to `android/app/build.gradle`, then `./gradlew bundleRelease` (an `.aab`).
3. Keep `android/` out of git; `tools/android-setup.js` re-applies all customisation after `cap add android`.

## Test checklist (on a real phone and a tablet)
- [ ] Compress an image, press **Preview**, then **Save**: file appears in Documents/Sutrapix (or the share sheet opens).
- [ ] Back button: preview closes, then tool closes, then app exits.
- [ ] Airplane mode: every tool still works.
- [ ] Rotate the tablet: layout adapts, no horizontal scroll.
- [ ] Settings > Save location: switch between folder and share sheet.

## Not included yet
A fully native Kotlin/Compose UI, "Share to Sutrapix" / "Open with" intents (needs a native intent plugin), and Play Store signing. These were not built or tested here because the build sandbox has no Android SDK.
