'use strict';
/* Optional auto-update. Only active in a packaged app when an update feed is configured (PIXELKIT_UPDATE_URL or updateUrl in www/config.js).
   The feed is a folder holding the electron-builder output (latest.yml + installers). With no feed this does nothing. */
const { dialog } = require('electron');
module.exports = function createUpdater({ app, getWindow, config }) {
  let au = null, ready = false;
  function init() {
    if (ready || !app.isPackaged || !/^https:\/\//.test(config.updateUrl || '')) return false;
    try { au = require('electron-updater').autoUpdater; au.setFeedURL({ provider: 'generic', url: config.updateUrl }); au.autoDownload = true; au.autoInstallOnAppQuit = true; ready = true; } catch { return false; }
    return true;
  }
  async function check(interactive) {
    if (!init()) { if (interactive) dialog.showMessageBox(getWindow(), { type: 'info', message: 'Updates are not configured', detail: 'Download the latest version from your PixelKit website.' }); return false; }
    return new Promise(resolve => {
      const done = v => { for (const ev of ['update-not-available', 'update-downloaded', 'error']) au.removeAllListeners(ev); resolve(v); }, res = done;
      au.once('update-not-available', () => { if (interactive) dialog.showMessageBox(getWindow(), { type: 'info', message: 'PixelKit is up to date', detail: 'Version ' + app.getVersion() }); res(false); });
      au.once('update-downloaded', async info => { const r = await dialog.showMessageBox(getWindow(), { type: 'info', buttons: ['Restart now', 'Later'], defaultId: 0, message: 'Update ready', detail: 'PixelKit ' + info.version + ' will be installed.' }); if (r.response === 0) au.quitAndInstall(); res(true); });
      au.once('error', e => { if (interactive) dialog.showMessageBox(getWindow(), { type: 'warning', message: 'Could not check for updates', detail: String(e && e.message || e).slice(0, 200) }); res(false); });
      au.checkForUpdates().catch(() => done(false));
    });
  }
  return { check, auto: () => { setTimeout(() => check(false), 15000); } };
};
