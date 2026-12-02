'use strict';
/* The only doors between the web UI and the operating system. Every handler checks who is asking and validates its input. */
const { ipcMain, dialog, shell, app } = require('electron');
const fs = require('fs'), path = require('path');
const { ORIGIN, FILE_EXT, MAX_SAVE_BYTES } = require('./config');
const { readFiles } = require('./files');

const trusted = e => { try { return e.senderFrame && e.senderFrame.url.startsWith(ORIGIN + '/'); } catch { return false; } };
const { safeName, freeName, isDir } = require('./util');

function register({ store, getWindow, config, updater }) {
  const h = (ch, fn) => ipcMain.handle(ch, (e, ...a) => { if (!trusted(e)) throw new Error('untrusted sender'); return fn(e, ...a); });

  h('pk:info', () => ({ version: app.getVersion(), platform: process.platform, api: config.api, downloads: app.getPath('downloads'), packaged: app.isPackaged }));
  h('pk:getSettings', () => ({ saveMode: store.get('saveMode', 'ask'), saveDir: store.get('saveDir', '') }));
  h('pk:setSettings', (e, s) => { const mode = ['ask', 'folder', 'downloads'].includes(s && s.saveMode) ? s.saveMode : 'ask'; store.set({ saveMode: mode, saveDir: s && isDir(s.saveDir) ? s.saveDir : store.get('saveDir', '') }); return true; });

  h('pk:chooseFolder', async () => {
    const r = await dialog.showOpenDialog(getWindow(), { title: 'Choose where PixelKit saves files', properties: ['openDirectory', 'createDirectory'], defaultPath: store.get('saveDir') || app.getPath('downloads') });
    if (r.canceled || !r.filePaths[0]) return null; store.set({ saveDir: r.filePaths[0], saveMode: 'folder' }); return r.filePaths[0];
  });

  h('pk:save', async (e, name, bytes, opts = {}) => {
    const buf = Buffer.from(bytes); if (!buf.length || buf.length > MAX_SAVE_BYTES) throw new Error('Nothing to save or file too large');
    const fname = safeName(name), mode = ['ask', 'folder', 'downloads'].includes(opts.mode) ? opts.mode : store.get('saveMode', 'ask');
    let target, auto = true;
    if (mode === 'folder' && isDir(store.get('saveDir'))) target = freeName(store.get('saveDir'), fname);
    else if (mode === 'downloads') { const d = path.join(app.getPath('downloads'), 'PixelKit'); fs.mkdirSync(d, { recursive: true }); target = freeName(d, fname); }
    else {
      const ext = path.extname(fname).slice(1), r = await dialog.showSaveDialog(getWindow(), { title: 'Save file', defaultPath: path.join(isDir(store.get('lastDir')) ? store.get('lastDir') : app.getPath('downloads'), fname), filters: ext ? [{ name: ext.toUpperCase() + ' file', extensions: [ext] }, { name: 'All files', extensions: ['*'] }] : undefined });
      if (r.canceled || !r.filePath) return { canceled: true }; target = r.filePath; auto = false; store.set({ lastDir: path.dirname(target) });
    }
    if (!auto) { await fs.promises.writeFile(target, buf); return { path: target }; }
    for (let i = 0; i < 50; i++) {   // exclusive create: two quick saves of the same name never overwrite each other
      try { await fs.promises.writeFile(target, buf, { flag: 'wx' }); return { path: target }; }
      catch (e) { if (e.code !== 'EEXIST') throw e; target = freeName(path.dirname(target), fname); }
    }
    throw new Error('Could not find a free file name');
  });

  h('pk:reveal', (e, p) => { if (typeof p === 'string' && path.isAbsolute(p) && fs.existsSync(p)) shell.showItemInFolder(p); return true; });
  h('pk:openExternal', (e, url) => { if (/^https:\/\//.test(String(url))) { shell.openExternal(url); return true; } return false; });
  h('pk:openDialog', async () => {
    const r = await dialog.showOpenDialog(getWindow(), { title: 'Open files', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Images and documents', extensions: ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif', 'heic', 'docx', 'doc', 'odt', 'rtf', 'xlsx', 'xls', 'csv', 'pptx', 'epub'] }, { name: 'All files', extensions: ['*'] }] });
    return r.canceled ? [] : readFiles(r.filePaths.filter(p => FILE_EXT.test(p)));
  });
  h('pk:checkUpdates', () => updater.check(true));
}
module.exports = { register, safeName, freeName };
