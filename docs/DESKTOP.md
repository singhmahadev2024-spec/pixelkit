# PixelKit Desktop (Windows, macOS, Linux)

Electron app rebuilt with a layered main process and a locked-down renderer. The UI is the shared web app in `www/`, loaded from a private `app://pixelkit` scheme so it works fully offline.

```
desktop/
  main/index.js     lifecycle: single instance, OS file-open, protocol, wiring
  main/window.js    window + remembered size, hardened webPreferences, navigation lock, CSP header
  main/menu.js      native menu (File / Tools / View / Help); commands go to the UI via preload
  main/ipc.js       the only OS doors: save, choose folder, reveal, open dialog, settings, external links
  main/files.js     files handed over by the OS (double-click, Open with, command line)
  main/store.js     settings.json in the user-data folder, atomic writes
  main/updater.js   optional auto-update from your own HTTPS feed
  main/util.js      file-name sanitising / unique names (unit tested)
  main/config.js    constants + content-security-policy
  preload/index.js  contextBridge API: window.pkDesktop (no Node in the page)
```

Security: `contextIsolation`, `sandbox`, no `nodeIntegration`, strict CSP (no remote scripts, no eval), every IPC call checks the sender URL, only `https` links open externally, file names are sanitised, no overwrite (`name (1).pdf`).

Desktop features: **Save As / fixed folder / Downloads/PixelKit**, *Show in folder*, preview, recent files, pinned tools, Open-with and file associations (pdf, images, docx, xlsx, pptx, epub), drag files anywhere, keyboard shortcuts (Ctrl+O/S/K/H/, and Ctrl+1-4 for sections), status bar (online/offline, save location), window state memory, single instance.

Updates: put the electron-builder output (`latest.yml` + installers) on an HTTPS folder and set `updateUrl` in `www/config.js` (or `PIXELKIT_UPDATE_URL`). With no feed, the app never checks.

```bash
npm install && npm run desktop           # run
npm run test:desktop                     # tests that need no Electron binary
npx electron-builder                     # installers in dist/
```
