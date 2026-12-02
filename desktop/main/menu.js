'use strict';
const { Menu, shell } = require('electron');
/* Native menu. Items that need the web UI send a command through the preload bridge (onMenu). */
module.exports = function buildMenu({ app, getWindow, config, updater, openFiles }) {
  const send = c => () => { const w = getWindow(); if (w) { w.webContents.send('pk:menu', c); } };
  const mac = process.platform === 'darwin', api = /^https?:\/\//.test(config.api) ? config.api : '';
  const t = [
    ...(mac ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [{ label: 'Open files…', accelerator: 'CmdOrCtrl+O', click: openFiles }, { label: 'Save results', accelerator: 'CmdOrCtrl+S', click: send('save') }, { label: 'Recent files', accelerator: 'CmdOrCtrl+H', click: send('history') }, { type: 'separator' }, { label: 'Settings…', accelerator: 'CmdOrCtrl+,', click: send('settings') }, { type: 'separator' }, mac ? { role: 'close' } : { role: 'quit' }] },
    { role: 'editMenu' },
    { label: 'Tools', submenu: [{ label: 'Image tools', accelerator: 'CmdOrCtrl+1', click: send('go:img') }, { label: 'PDF tools', accelerator: 'CmdOrCtrl+2', click: send('go:pdf') }, { label: 'Quick tools', accelerator: 'CmdOrCtrl+3', click: send('go:more') }, { label: 'PDF suite', accelerator: 'CmdOrCtrl+4', click: send('go:suite') }] },
    { label: 'View', submenu: [{ role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { type: 'separator' }, { role: 'togglefullscreen' }, ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' }, { role: 'reload' }])] },
    { role: 'windowMenu' },
    { label: 'Help', submenu: [{ label: 'Privacy', click: send('privacy') }, { label: 'Check for updates…', click: () => updater.check(true) }, ...(api ? [{ type: 'separator' }, { label: 'Open website', click: () => shell.openExternal(api + '/') }, { label: 'Admin panel (opens in browser)', click: () => shell.openExternal(api + '/admin/') }] : []), { type: 'separator' }, { label: 'About PixelKit ' + app.getVersion(), enabled: false }] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(t));
};
