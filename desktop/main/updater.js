'use strict';
/* Optional auto-update. Only active in a packaged app when an update feed is configured (SUTRAPIX_UPDATE_URL or updateUrl in www/config.js).
   The feed is a folder holding the electron-builder output (latest.yml + installers). With no feed this does nothing. */
const { dialog, shell } = require('electron');
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const { compareVersions, latestRelease } = require('./releases');
module.exports = function createUpdater({ app, getWindow, config }) {
  let au = null, ready = false;
  function init() {
    if (ready || !app.isPackaged || !/^https:\/\//.test(config.updateUrl || '')) return false;
    try { au = require('electron-updater').autoUpdater; au.setFeedURL({ provider: 'generic', url: config.updateUrl }); au.autoDownload = true; au.autoInstallOnAppQuit = true; ready = true; } catch { return false; }
    return true;
  }
  let skipped = '';
  /** Download the new version inside the app, then install it: Windows runs the installer, Linux swaps the AppImage, macOS opens the disk image. */
  async function installInApp(rel) {
    const win = getWindow(), say = t => { try { win && win.webContents.send('pk:menu', 'toast:' + t); } catch { } };
    const dir = path.join(app.getPath('temp'), 'sutrapix-update'); fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, path.basename(rel.asset.name));
    try {
      const r = await require('electron').net.fetch(rel.asset.url); if (!r.ok) throw new Error('Server answered ' + r.status);
      const total = +r.headers.get('content-length') || rel.asset.size || 0, out = fs.createWriteStream(file), rd = r.body.getReader(); let got = 0, shown = -1;
      for (;;) { const { done, value } = await rd.read(); if (done) break; if (!out.write(value)) await new Promise(ok => out.once('drain', ok)); got += value.length; if (total) { const pc = Math.floor(100 * got / total); if (win) win.setProgressBar(got / total); if (pc !== shown && pc % 5 === 0) { shown = pc; say('Downloading the update… ' + pc + '%'); } } }
      await new Promise((ok, bad) => out.end(e => e ? bad(e) : ok()));
      if (total && got !== total) throw new Error('The download was cut short');
    } catch (e) { if (win) win.setProgressBar(-1); fs.rmSync(file, { force: true }); dialog.showMessageBox(win, { type: 'warning', message: 'Could not download the update', detail: String(e && e.message || e).slice(0, 200) + '\nCheck your internet connection and try again.' }); return; }
    if (win) win.setProgressBar(-1);
    if (process.platform === 'win32') { say('Starting the installer…'); spawn(file, [], { detached: true, stdio: 'ignore' }).unref(); setTimeout(() => app.quit(), 800); }
    else if (process.platform === 'linux' && process.env.APPIMAGE) {
      try { const target = process.env.APPIMAGE, next = target + '.new'; fs.copyFileSync(file, next); fs.chmodSync(next, 0o755); fs.renameSync(next, target); fs.rmSync(file, { force: true }); say('Restarting…'); spawn(target, [], { detached: true, stdio: 'ignore' }).unref(); setTimeout(() => app.quit(), 800); }
      catch (e) { shell.showItemInFolder(file); dialog.showMessageBox(win, { type: 'info', message: 'Update downloaded', detail: 'Could not replace the running app. The new version is in the folder that just opened.' }); }
    } else { await shell.openPath(file); dialog.showMessageBox(win, { type: 'info', message: 'Update downloaded', detail: process.platform === 'darwin' ? 'Drag Sutrapix into Applications in the window that just opened, replacing the old one, then start it again.' : 'The new version was opened. Follow its steps to finish installing.' }); }
  }

  async function checkGithub(interactive) {
    const win = getWindow();
    try {
      const rel = await latestRelease(config.repo, (u, o) => require('electron').net.fetch(u, o), process.platform);
      if (!rel || compareVersions(rel.version, app.getVersion()) <= 0) { if (interactive) dialog.showMessageBox(win, { type: 'info', message: 'Sutrapix is up to date', detail: 'Version ' + app.getVersion() }); return false; }
      if (!interactive && skipped === rel.version) return false;
      const buttons = [rel.asset ? 'Update now' : 'Open release page', 'Later']; if (!interactive) buttons.push('Skip this version');
      const r = await dialog.showMessageBox(win, { type: 'info', buttons, defaultId: 0, cancelId: 1, message: 'Sutrapix ' + rel.version + ' is available', detail: (rel.notes ? rel.notes + '\n\n' : '') + 'You have ' + app.getVersion() + '. Your settings and history are kept when you install the new version.' });
      if (r.response === 0) { if (rel.asset) await installInApp(rel); else shell.openExternal(rel.page); }
      else if (r.response === 2) skipped = rel.version;
      return true;
    } catch (e) { if (interactive) dialog.showMessageBox(win, { type: 'warning', message: 'Could not check for updates', detail: String(e && e.message || e).slice(0, 200) + '\nCheck your internet connection and try again.' }); return false; }
  }
  async function check(interactive) {
    if (!init()) return checkGithub(interactive);   // no private feed configured: use the public GitHub releases
    return new Promise(resolve => {
      const done = v => { for (const ev of ['update-not-available', 'update-downloaded', 'error']) au.removeAllListeners(ev); resolve(v); }, res = done;
      au.once('update-not-available', () => { if (interactive) dialog.showMessageBox(getWindow(), { type: 'info', message: 'Sutrapix is up to date', detail: 'Version ' + app.getVersion() }); res(false); });
      au.once('update-downloaded', async info => { const r = await dialog.showMessageBox(getWindow(), { type: 'info', buttons: ['Restart now', 'Later'], defaultId: 0, message: 'Update ready', detail: 'Sutrapix ' + info.version + ' will be installed.' }); if (r.response === 0) au.quitAndInstall(); res(true); });
      au.once('error', e => { if (interactive) dialog.showMessageBox(getWindow(), { type: 'warning', message: 'Could not check for updates', detail: String(e && e.message || e).slice(0, 200) }); res(false); });
      au.checkForUpdates().catch(() => done(false));
    });
  }
  return { check, auto: () => { setTimeout(() => check(false), 15000); setInterval(() => check(false), 6 * 3600e3).unref(); } };
};
