# Sutrapix architecture

One codebase, three front ends, one optional server.

```
                    ┌────────────────────────── www/ (single web app) ─────────────────────────┐
 Browser / PWA ────▶│  UI (index.html, theme.css)  ·  tools (app.js, pdftools.js, suite.js …)  │
 Desktop (Electron) ▶│  tracking + sharing (track.js)  ·  service worker (offline)              │
 Android (Capacitor)▶└───────────────────────────────┬──────────────────────────────────────────┘
                                                      │ only when online + user consented
                                            ┌─────────▼─────────┐
                                            │ server/ (Express) │  /api/track  /api/upload  /f/:id
                                            │ SQLite + files    │  /admin  (separate admin panel)
                                            └───────────────────┘
```

See also `docs/ANDROID.md` and `docs/DESKTOP.md`. Every front end talks to the OS only through `www/platform.js` (ports and adapters): `Platform.save`, `chooseFolder`, `onBack`, `onOpenFiles`. Desktop supplies `window.pkDesktop` (preload), Android uses Capacitor plugins, the website uses the File System Access API or a normal download.

## Android layers (Capacitor, clean separation)

| Layer | Where | Responsibility |
|---|---|---|
| Presentation | `www/index.html`, `theme.css`, `app.js` UI code | Screens, catalog, options, results. No network code. |
| Domain | `www/pdftools.js`, `converters.js`, `pdfplus.js`, `suite.js`, `quick.js`, `crypto.js`, `editor.js` | Every tool as a pure function `(files, options) → results`. Runs fully offline in the WebView. |
| Platform adapters | `app.js` (`saveBlob`, `nativeCap`), `track.js` (`platform`) | The only code that knows about Android: Filesystem + Share plugins for saving, `Capacitor.isNativePlatform()` for the platform tag. |
| Data / remote | `track.js`, `config.js` | Anonymous analytics queue (offline-safe). One base URL (`PK_CONFIG.api`). |
| Shell | `capacitor.config.json`, `android/` (generated) | WebView host, permissions (none beyond default), app id `com.i3mitrakosh.sutrapix`. |

Rules the layers follow:
1. Domain code never touches the network or platform APIs. It can be tested in a plain browser (`npm test`).
2. Anything native goes through one adapter function; the web fallback is the same function.
3. Remote calls live only in `track.js` (anonymous stats; there is no user-facing upload or share feature, sharing links are an admin-panel tool); with `api` empty the app is 100% offline and nothing is ever sent.
4. Offline-first: assets precached by `sw.js`; heavy libraries (PDF, OCR, Office) lazy-load and are cached on first use.
5. Release builds are produced by CI (`.github/workflows/build.yml`); `PK_API` secret injects the live server URL into `www/config.js`.

## Server

* `server/public.js` – anonymous `/api/track`, `/api/upload` (1 h TTL, 25 MB, type allow-list), `/f/:id`, early delete with a per-upload token, Razorpay webhook, sweeper.
* `server/admin.js` – cookie-session admin API (`/admin/api/*`), scrypt password, rate-limited login, audit log, CSV export.
* `server/admin/` – the admin panel (plain JS, strict CSP: no inline scripts or styles).
* `server/db.js` – SQLite (`node:sqlite`); tables `events`, `uploads`, `revenue`, `error_status`, `settings`, `audit`.

## Privacy by design

* Anonymous stats are on by default (no prompt). Users can switch them off, and see/delete their uploads, in Privacy & data; the admin can switch tracking off site-wide.
* Not collected: files, file names, file contents, IP addresses (only a salted hash that rotates daily), emails (scrubbed from error text).
* Uploads: only the admin can upload (Admin > Server uploads); the file is deleted after `UPLOAD_TTL_HOURS` (default 1, sweeper every minute) or earlier by the admin. Users cannot upload or share.
* Retention: admin records (events, upload history) are kept until the admin deletes them (Admin → Settings); set `EVENT_RETENTION_DAYS` > 0 only if you want auto-purge.

## Going live

1. Deploy `Dockerfile` (Render: `render.yaml`, Fly: `fly.toml`) with a persistent disk on `/data`.
2. Set `ADMIN_PASSWORD`, `PUBLIC_URL`, put HTTPS in front (Render/Fly do this).
3. Open `https://your-domain/admin/`, sign in, change the password.
4. For the apps, set GitHub secret `PK_API=https://your-domain` and run **Build Sutrapix apps**.
5. Revenue: Razorpay → webhook `https://your-domain/api/webhooks/razorpay` (event `payment.captured`) with `RAZORPAY_WEBHOOK_SECRET`; other income (ads, donations) is added in Admin → Revenue.

## Updates

Every build reads the newest release from GitHub (`repo` in `www/config.js`); nothing else needs hosting.

| Where | How it updates |
|---|---|
| Website / installed web app | The service worker re-checks hourly and on focus. A new deploy changes its cache name, so users see "A new version is ready — Reload". |
| Desktop | `desktop/main/updater.js` asks GitHub 15 s after start and every 6 h, and shows the new version with a Download button (Help → Check for updates does it on demand). A private feed (`SUTRAPIX_UPDATE_URL`) switches it to silent electron-updater installs. |
| Android | `www/update.js` checks GitHub after start and from Settings → Check for updates, then offers the new APK. |

To ship an update: bump `version` in `package.json`, push, then run the "Build Sutrapix apps" workflow with a tag such as `v1.2.1`. `npm run gen-sw` stamps that version into `www/config.js`, which is what the apps compare against.

## Image Studio
`www/studio.js` registers 160+ single-purpose image tools under `section: "studio"` (own tab). It reuses the shared pipeline in `app.js`; each tool is a small canvas function. Background tools come from `bgtools.js`.

## Background Studio
`www/bgstudio.js` adds a separate tab with 20 background tools (removal for people, plain, uneven, colour and logo backgrounds; colour, gradient, blur, picture, pattern and studio backdrops; passport and shop photos; edge refiner, shadow, sticker and a hand touch-up brush). It reuses the cut-out engine in `bgtools.js`.

## Biodata Maker
`www/biodata.js` draws 1,600 matrimonial biodata templates (10 layouts x 20 colour themes x 8 decorations; 600 of them carry Lord Ganesha, drawn by `www/ganesha.js`) on canvas, with a form editor, live preview and PDF/PNG/JPG/JSON export. Data stays in localStorage. Exam photo, signature, print-sheet and click-to-select tools were added to `bgstudio.js`.
