'use strict';
const { BrowserWindow, shell, session } = require('electron');
const path = require('path');
const { ORIGIN, WWW, csp } = require('./config');
/* One main window: remembers size/position, hardened web preferences, only app:// pages are ever loaded inside it. */
module.exports = function createMainWindow({ store, config }) {
  const b = store.get('bounds', { width: 1280, height: 820 });
  const win = new BrowserWindow({
    ...b, minWidth: 480, minHeight: 520, title: 'Sutrapix', show: false, backgroundColor: '#FCF7EC', icon: path.join(WWW, 'icon-512.png'),
    webPreferences: { preload: path.join(__dirname, '..', 'preload', 'index.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, spellcheck: false, backgroundThrottling: false }
  });
  if (store.get('maximized')) win.maximize();
  win.once('ready-to-show', () => win.show());
  const saveBounds = () => { if (!win.isMaximized() && !win.isMinimized() && !win.isFullScreen()) store.set({ bounds: win.getBounds(), maximized: false }); };
  win.on('resize', saveBounds); win.on('move', saveBounds); win.on('maximize', () => store.set({ maximized: true })); win.on('unmaximize', () => store.set({ maximized: false }));
  session.defaultSession.webRequest.onHeadersReceived((d, cb) => cb({ responseHeaders: { ...d.responseHeaders, 'Content-Security-Policy': [csp(config.api)] } }));
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(perm === 'clipboard-sanitized-write' || perm === 'clipboard-read'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(ORIGIN + '/')) { e.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); } });
  win.loadURL(ORIGIN + '/index.html');
  return win;
};
