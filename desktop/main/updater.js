'use strict';
/* Optional auto-update. Only active in a packaged app when an update feed is configured (PIXELKIT_UPDATE_URL or updateUrl in www/config.js).
   The feed is a folder holding the electron-builder output (latest.yml + installers). With no feed this does nothing. */
const { dialog, shell } = require('electron');
const { compareVersions, latestRelease } = require('./releases');
module.exports = function createUpdater({ app, getWindow, config }) {
  let au = null, ready = false;
  function init() {
    if (ready || !app.isPackaged || !/^https:\/\//.test(config.updateUrl || '')) return false;
    try { au = require('electron-updater').autoUpdater; au.setFeedURL({ provider: 'generic', url: config.updateUrl }); au.autoDownload = true; au.autoInstallOnAppQuit = true; ready = true; } catch { return false; }
    return true;
  }
  let skipped = '';
  async function checkGithub(interactive) {
    const win = getWindow();
    try {
      const rel = await latestRelease(config.repo, (u, o) => require('electron').net.fetch(u, o), process.platform);
      if (!rel || compareVersions(rel.version, app.getVersion()) <= 0) { if (interactive) dialog.showMessageBox(win, { type: 'info', message: 'PixelKit is up to date', detail: 'Version ' + app.getVersion() }); return false; }
      if (!interactive && skipped === rel.version) return false;
      const buttons = [rel.asset ? 'Download' : 'Open release page', 'Later']; if (!interactive) buttons.push('Skip this version');
      const r = await dialog.showMessageBox(win, { type: 'info', buttons, defaultId: 0, cancelId: 1, message: 'PixelKit ' + rel.version + ' is available', detail: (rel.notes ? rel.notes + '\n\n' : '') + 'You have ' + app.getVersion() + '. Your settings and history are kept when you install the new version.' });
      if (r.response === 0) shell.openExternal(rel.asset ? rel.asset.url : rel.page);
      else if (r.response === 2) skipped = rel.version;
      return true;
    } catch (e) { if (interactive) dialog.showMessageBox(win, { type: 'warning', message: 'Could not check for updates', detail: String(e && e.message || e).slice(0, 200) + '\nCheck your internet connection and try again.' }); return false; }
  }
  async function check(interactive) {
    if (!init()) return checkGithub(interactive);   // no private feed configured: use the public GitHub releases
    return new Promise(resolve => {
      const done = v => { for (const ev of ['update-not-available', 'update-downloaded', 'error']) au.removeAllListeners(ev); resolve(v); }, res = done;
      au.once('update-not-available', () => { if (interactive) dialog.showMessageBox(getWindow(), { type: 'info', message: 'PixelKit is up to date', detail: 'Version ' + app.getVersion() }); res(false); });
      au.once('update-downloaded', async info => { const r = await dialog.showMessageBox(getWindow(), { type: 'info', buttons: ['Restart now', 'Later'], defaultId: 0, message: 'Update ready', detail: 'PixelKit ' + info.version + ' will be installed.' }); if (r.response === 0) au.quitAndInstall(); res(true); });
      au.once('error', e => { if (interactive) dialog.showMessageBox(getWindow(), { type: 'warning', message: 'Could not check for updates', detail: String(e && e.message || e).slice(0, 200) }); res(false); });
      au.checkForUpdates().catch(() => done(false));
    });
  }
  return { check, auto: () => { setTimeout(() => check(false), 15000); setInterval(() => check(false), 6 * 3600e3).unref(); } };
};
