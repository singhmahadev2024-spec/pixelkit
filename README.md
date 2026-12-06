# Sutrapix: offline image toolkit (Desktop + Android)

One codebase (`www/`), no dependencies, no server, no uploads. Everything is processed on the device, so it works with or without internet.

Two tabs: **Image tools** and **PDF tools** (separate file lists and sidebar search).

PDF tools (offline via bundled pdf-lib + pdf.js in `www/vendor/`): Compress/Resize to KB or MB, Increase size, Merge (+images, optional compress), Split, Delete/Rearrange/Extract pages, Rotate, Crop margins, Page size (A4/Letter...), Pages per sheet, PDF to JPG/PNG, Crop image from page, PDF to text + word count, B&W/grayscale/contrast, Unlock (with password), Text to PDF (incl. Hindi), Add text, Sign/add image (draw, type, upload), Fill form, Highlight words, Redact, Page numbers/Bates, Watermark, Shipping label cropper.
Also included: Word/Excel/PowerPoint/EPUB to PDF, PDF to Word/Excel/EPUB, OCR (English + Hindi, PDF and images), password protect (AES-128), tamper-evident Seal + Verify, PowerPoint viewer/presenter, and a full PDF editor (edit text, add text, whiteout, highlight, draw, images).

Honest limits: Office conversion is a simplified re-layout (fonts, columns and floating objects are not reproduced); PDF to Word keeps text but not images/layout; the editor whitens out old text rather than deleting it (use Redact when the text must be gone); "Seal" is a tamper seal, not a certificate signature (it can't validate Pi7/Adobe certificates); legacy .doc/.ppt/.odt/.rtf are not supported, only .docx/.pptx/.xlsx/.xls/.csv/.epub.
OCR data (~12 MB) lives in `www/vendor/ocr/`. Desktop serves the app over a private `app://` scheme so workers and encryption work; from a browser use http://localhost or https (not file://).

**Quick tools** (third tab): a catalog of 48 ready-made tools. Size presets (6x2 cm, 4x2 cm, 300x300, 200x230, 140x60, 1024x576, 240x320, 320x240, 4x5 cm, 1x1, 480x640, 512x512, Facebook no-crop), compress to 20/100 KB or between limits (10-20, 30-100), increase size in MB, passport photos (blue/white background, Bangladesh, 2x2, print sheets), add white background (offline AI cut-out), exam helpers (TNPSC photo and signature, NEET, GATE), DPI tools (increase, NADRA 600 DPI), reduce resolution, combine images with borders, resize and crop, zoom out, mirror, invert, black to white, bulk watermark (text or logo), colour palette with HEX/RGB, Gaussian blur (whole or background only), blur part of an image, skin/face retouching and wrinkle smoothing, and signature makers (English, Hindi, Marathi, Tamil, typed or drawn).
Notes: exam presets are common starting points, always confirm limits in the official notice. Background cut-out uses a bundled MediaPipe selfie model (`www/vendor/mp`, works best on people; choose "Plain background" for flat backgrounds). Retouching uses classic filters (bilateral smoothing + skin-colour mask), not an AI face model. Signature fonts are the 22 open-licence handwriting fonts in `www/fonts` (14 Latin, 4 Devanagari, 5 Tamil).
After adding or removing files in `www/`, run `npm run gen-sw` to refresh the offline cache list.

Image tools: Compress to exact KB, Increase size in KB, Resize (px/cm/mm/in + presets), Passport/ID photo + print sheets,
Crop (free/ratio/circle), Rotate/Flip, Filters (B&W, grayscale, blur, pixelate, brightness...), Watermark/Add text,
Border/Background, Convert (JPG/PNG/WebP, strips EXIF/GPS, sets DPI), Images to PDF, Join images, Image info/DPI check.
Supports batch processing, drag/drop, paste, and "Download all" as ZIP.

## Run now (any browser, works offline after first load)
    cd www && python3 -m http.server 8080      # open http://localhost:8080, then "Install app" in Chrome/Edge
On Android: open the hosted copy in Chrome -> menu -> "Install app". After the first visit it works fully offline.

## Desktop app (Windows / macOS / Linux)
    npm install
    npm start                  # run
    npm run dist:win           # .exe installer + portable   (run on Windows)
    npm run dist:mac           # .dmg                         (run on a Mac)
    npm run dist:linux         # AppImage

## Android APK (Capacitor)
Needs Node + Android Studio (JDK 17).
    npm install
    npx cap add android
    npx cap sync android
    npx cap open android       # Build > Build APK(s) in Android Studio
The app uses Capacitor Filesystem + Share so results open the Android share sheet (Save to Files, Drive, WhatsApp). This path is untested on a real device.
Or from the command line: `cd android && ./gradlew assembleDebug` -> android/app/build/outputs/apk/debug/

## Tests
    npm test                   # ZIP / PDF / DPI logic

## Extending
Each tool is one object in `TOOLS` in `www/app.js` (fields + an `one(canvas, options)` function). Heavy offline features
(OCR, AI background removal) can be added by bundling tesseract.js / an ONNX model into `www/` and listing the files in `sw.js`.


## PDF suite tab (about 90 cards)

A fourth tab that mirrors the Pi7 PDF page: Most used, Compress, Merge & Split, Convert to PDF, Convert from PDF, Edit/Sign/Fill, Organize, Protect, Shipping label croppers and the "Compress PDF to 20 KB ... 10 MB" size presets. Every card opens a working tool.

New engine pieces (`www/pdfplus.js`):
- **Keep-text compression**: recompresses the pictures inside the PDF first (text stays real text). If that cannot reach the size, pages are redrawn as images with an invisible text layer so they stay searchable (Latin text only).
- **Extract pictures** from a PDF, **split by maximum file size**, **per-page crop**, **merge + keep only chosen pages**.
- **Label croppers** (Meesho / Flipkart / Amazon): finds the label by the separator line or blank gap, skips invoice pages by their text, outputs 4x6 in or 4 per A4.
- Word to PDF also reads .odt, .rtf and legacy .doc (text only).
- Editor: add links, delete pages, add blank pages.

Known limits: OCR languages other than English/Hindi download their data once from the internet; label detection is best-effort, so check the first page; "Verify signed PDF" checks Sutrapix seals, not Pi7 signatures; Unlock re-draws pages (text stays searchable); legacy .doc gives plain text.

## Design ("Darkroom & Paper", RGB green + saffron)

`www/theme.css` holds the whole look as CSS variables: India green `rgb(19,136,8)`, saffron `rgb(255,153,51)`, warm paper `rgb(252,247,236)`. Fonts (Fraunces, Inter, JetBrains Mono) are bundled in `www/fonts`, so it looks the same offline. Each tab opens a catalogue (icon cards, filter chips, privacy strip); Ctrl/Cmd+K focuses search; the moon button switches light/dark.

## Running and building

- **Web (online + offline):** host the `www` folder (or `sutrapix-web.zip`) on any static HTTPS host. First visit saves the app; after that it works offline and can be installed (Install button, Chrome/Edge/Android). See `HOSTING.txt` in the web zip. Locally: `npm run serve`.
- **Desktop (Windows / Mac / Linux):** `npm install`, then `npm start` to run, or `npm run dist:win|dist:mac|dist:linux` to make installers (needs internet once to fetch Electron).
- **Android:** `npm install`, `npx cap add android`, `npx cap sync android`, open `android/` in Android Studio, Build > Build APK.
- **No local toolchain?** Push this folder to a GitHub repo and run the "Build Sutrapix apps" workflow (Actions tab): it produces the Windows .exe, Linux AppImage, macOS .dmg and an Android .apk as downloads.
- **Speed:** the page loads about 250 KB of scripts; PDF, Excel, Word and OCR libraries load only when a tool needs them (and quietly in the background), and the service worker keeps everything for offline use.

## Website, admin panel and tracking (new)

`server/` is a Node 22 + Express + SQLite backend that serves the website (`www/`), a separate **admin panel** at `/admin`, anonymous usage tracking, and an admin-only **file link tool** (files auto-deleted after 1 hour).

```bash
cd server && npm install
ADMIN_PASSWORD='a-long-password' npm start     # http://localhost:8080  ·  admin: /admin
npm test                                       # API tests (tracking, uploads, sweep, admin, webhook)
```

Admin panel: overview (visitors, active now, tool runs, errors, files on server, revenue), tools used, error tracking (grouped, resolve), server uploads (what is stored and when it is deleted), visitors (platform, browser, OS, device, country), live activity, revenue (manual + Razorpay webhook), settings, audit log, CSV export.

Anonymous stats are on by default (users can switch them off in Settings > Privacy). Users have no upload or share feature; files never leave their device. Desktop and Android builds report to the same server when `www/config.js` `api` is set (CI: secret `PK_API`); with it empty they are fully offline.

Deploy: `Dockerfile`, `render.yaml`, `fly.toml`. Details and Android layering: `docs/ARCHITECTURE.md`.

## Apps and features (v1.1)
* **Preview** any result (image zoom, PDF pages) before saving; **Save location** settings on every platform (desktop Save As/folder, Android Documents/Sutrapix or share sheet, browser folder picker where supported).
* **Recent files**, **pinned tools**, **Save all**, keyboard shortcuts, drag files anywhere, Open-with on desktop.
* Desktop rebuilt with a secure main/preload/IPC structure: `docs/DESKTOP.md`. Android shell with bottom navigation, back-button handling, safe areas, adaptive icon: `docs/ANDROID.md`.
* Sharing links exist only in the admin panel (Admin > Server uploads); users never see an upload or share option.

## License

MIT. See [LICENSE](LICENSE).

---
Designed and developed by I3 Mitrakosh Infotech Private Limited.

## Third-party libraries (MIT)
qrcode-generator (QR codes), omggif (GIF read/write), heic2any (HEIC decoding), plus the PDF, Office and OCR libraries already listed in `www/vendor`.

## Ganesha pictures

The Lord Ganesha pictures in `www/img/ganesha` were supplied by the app owner. Confirm you hold the rights to publish them before you distribute the app.

## Android (native app)
`android-native/` is a Kotlin / Jetpack Compose (Material 3, MVVM, single activity) app. It has a native top bar and navigation drawer for every module, a native file picker, save-to-Downloads and share bridge, and an in-app updater. The tools themselves are the bundled `www/` engine, so Android behaves exactly like the website and desktop app. Build: `cd android-native && gradle assembleRelease` (Android SDK required).

## Tracking and admin data
Every visit is a session (start, end, active time) with its actions: views, taps on controls, setting changes, tool runs, errors. Admin > Sessions, Users and Live activity show them with a per-session timeline. Typed text and file contents are never recorded. Biodata is saved to the database only after the person agrees in the app (Cloud backup), then automatically; Admin > Saved biodata lists, views, downloads and deletes it (every view is audit-logged). The person can restore it with their backup code or delete their copy.

## Accounts and sign-in
People can create an account with email + password, or sign in with Google, GitHub or Microsoft. A provider's button appears only when its keys are set on the server:
`GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_ID/GITHUB_CLIENT_SECRET`, `MICROSOFT_CLIENT_ID/MICROSOFT_CLIENT_SECRET`, plus `PUBLIC_URL` (https URL of the server). Register the redirect URL `PUBLIC_URL/api/auth/callback/<google|github|microsoft>` with each provider.
Once signed in, all events, sessions and the biodata backup belong to the account and follow it across devices; activity from before sign-in on that device is attached too. Admin > Accounts lists every account with its full history and can disable or delete it. Passwords are stored as salted scrypt hashes. The Android app returns from the browser through `sutrapix://auth`.

## Android architecture
`android-native/` follows a layered MVVM layout: `domain/` (models, version rules, no Android classes, unit-tested), `data/` (GitHub update repository, APK downloader, file saver, connectivity, preferences), `di/` (hand-wired AppContainer), `ui/` (Compose screens and ViewModels with single immutable state objects) and `web/` (the engine WebView and its JavaScript bridge). Updates are checked, downloaded and installed natively (with progress, cancel, install-permission and Offline-mode handling), not by the web page.
