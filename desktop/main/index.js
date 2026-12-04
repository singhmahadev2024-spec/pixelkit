'use strict';
/* Sutrapix desktop: main process entry. Layers:  index (lifecycle) -> window / menu / ipc / updater / store / files -> config.
   The UI itself is the shared web app in /www, loaded from a private app:// scheme (Workers, WebCrypto and the service worker behave like https). */
const { app, BrowserWindow, protocol, net, dialog, ipcMain } = require('electron');
const path = require('path'), { pathToFileURL } = require('url');
const C = require('./config'), { Store } = require('./store'), { pickFiles, readFiles } = require('./files');
const createMainWindow = require('./window'), buildMenu = require('./menu'), ipc = require('./ipc'), createUpdater = require('./updater');

protocol.registerSchemesAsPrivileged([{ scheme: C.SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
if (!app.requestSingleInstanceLock()) { app.quit(); } else main();

function main() {
  let win = null, store, config, updater, pending = pickFiles(process.argv.slice(app.isPackaged ? 1 : 2)), ready = false;
  const getWindow = () => (win && !win.isDestroyed() ? win : null);
  const deliver = async () => { const w = getWindow(); if (!w || !ready || !pending.length) return; const list = await readFiles(pending.splice(0)); if (list.length) { w.webContents.send('pk:open-files', list); if (w.isMinimized()) w.restore(); w.focus(); } };
  const openDialog = async () => { const r = await dialog.showOpenDialog(getWindow(), { properties: ['openFile', 'multiSelections'] }); if (!r.canceled) { pending.push(...pickFiles(r.filePaths)); deliver(); } };

  app.on('second-instance', (e, argv) => { pending.push(...pickFiles(argv.slice(1))); const w = getWindow(); if (w) { if (w.isMinimized()) w.restore(); w.focus(); } deliver(); });
  app.on('open-file', (e, p) => { e.preventDefault(); pending.push(...pickFiles([p])); deliver(); });   // macOS
  ipcMain.on('pk:ready', () => { ready = true; deliver(); });

  app.setAboutPanelOptions({ applicationName: 'Sutrapix', applicationVersion: app.getVersion(), copyright: 'Designed and developed by I3 Mitrakosh Infotech Private Limited', credits: 'Designed and developed by I3 Mitrakosh Infotech Private Limited' });
  app.whenReady().then(() => {
    store = new Store(path.join(app.getPath('userData'), 'settings.json'), { saveMode: 'ask', saveDir: '' });
    config = C.readConfig(); updater = createUpdater({ app, getWindow, config });
    protocol.handle(C.SCHEME, req => {
      const p = decodeURIComponent(new URL(req.url).pathname), file = path.normalize(path.join(C.WWW, p === '/' ? 'index.html' : p));
      if (!file.startsWith(C.WWW + path.sep) && file !== C.WWW) return new Response('Forbidden', { status: 403 });
      return net.fetch(pathToFileURL(file).toString()).then(r => { const h = new Headers(r.headers); h.set('Content-Security-Policy', C.csp(config.api)); return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h }); });
    });
    ipc.register({ store, getWindow, config, updater });
    win = createMainWindow({ store, config });
    buildMenu({ app, getWindow, config, updater, openFiles: openDialog });
    updater.auto();
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length && store) { ready = false; win = createMainWindow({ store, config }); } });
}
