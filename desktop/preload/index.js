'use strict';
/* Runs in an isolated world: exposes a small, explicit API to the web app (window.pkDesktop). No Node, no raw ipcRenderer. */
const { contextBridge, ipcRenderer } = require('electron');
const inv = (ch, ...a) => ipcRenderer.invoke(ch, ...a);
contextBridge.exposeInMainWorld('pkDesktop', {
  info: () => inv('pk:info'),
  getSettings: () => inv('pk:getSettings'),
  setSettings: s => inv('pk:setSettings', { saveMode: s && s.saveMode, saveDir: s && s.saveDir }),
  chooseFolder: () => inv('pk:chooseFolder'),
  save: (name, bytes, opts) => inv('pk:save', String(name), bytes, { mode: opts && opts.mode }),
  reveal: p => inv('pk:reveal', String(p)),
  openExternal: u => inv('pk:openExternal', String(u)),
  openFiles: () => inv('pk:openDialog'),
  checkUpdates: () => inv('pk:checkUpdates'),
  onOpenFiles: cb => { ipcRenderer.on('pk:open-files', (e, list) => cb(list)); ipcRenderer.send('pk:ready'); },
  onMenu: cb => ipcRenderer.on('pk:menu', (e, cmd) => cb(String(cmd)))
});
