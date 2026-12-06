/* Keeps Sutrapix current.
   - Website / installed web app: the service worker fetches new versions in the background; we tell you when one is ready.
   - Android: looks for a newer release on GitHub and offers the new APK.
   - Desktop: the app checks for itself (see desktop/main/updater.js); this file only adds the "Check now" button. */
(() => {
  /* the native Android app checks, downloads and installs updates itself (Kotlin); this file only forwards the "Check now" button */
  if (window.PKNative) { window.PKUpdate = { mode: 'Automatic (native)', check: () => { try { window.PKNative.checkUpdates(); } catch (e) { } return Promise.resolve('native'); } }; return; }
  const CFG = window.PK_CONFIG || {}, P = window.Platform, kind = P ? P.kind : 'web';
  const LS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
  const num = v => String(v || '').replace(/^v/i, '').split(/[.\-+]/).slice(0, 3).map(x => parseInt(x, 10) || 0);
  const newer = (a, b) => { const x = num(a), y = num(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
  const say = m => typeof toast === 'function' ? toast(m) : 0;

  function banner(text, actions) {
    document.querySelector('.pk-update')?.remove();
    const bar = document.createElement('div'); bar.className = 'pk-update'; bar.setAttribute('role', 'status');
    const t = document.createElement('span'); t.textContent = text; bar.append(t);
    for (const a of actions) { const b = document.createElement('button'); b.type = 'button'; b.className = 'pk-update-btn' + (a.primary ? ' primary' : ''); b.textContent = a.label; b.onclick = () => { bar.remove(); a.run && a.run(); }; bar.append(b); }
    document.body.append(bar); return bar;
  }

  /* ---------- website: service worker ---------- */
  let reg = null, hadController = !!(navigator.serviceWorker && navigator.serviceWorker.controller), shown = false;
  function webReady() { if (shown) return; shown = true; banner('A new version of Sutrapix is ready.', [{ label: 'Reload now', primary: true, run: () => location.reload() }, { label: 'Later' }]); }
  const offline = manual => { if (window.PKMode && !PKMode.net()) { if (manual) say('Offline mode is on. Switch to Automatic or Online in Settings to check for updates.'); return true; } return false; };
  async function webCheck(manual) {
    if (offline(manual)) return 'offline';
    if (!('serviceWorker' in navigator)) { if (manual) say('This browser keeps Sutrapix current automatically.'); return 'none'; }
    try {
      reg = reg || await navigator.serviceWorker.getRegistration(); if (!reg) { if (manual) say('You are using the latest version.'); return 'latest'; }
      await reg.update();
      if (reg.installing) await new Promise(res => { const w = reg.installing, t = setTimeout(res, 8000); w.addEventListener('statechange', () => { if (w.state === 'activated' || w.state === 'redundant') { clearTimeout(t); res(); } }); });
      await new Promise(r => setTimeout(r, 300));
      if (shown) return 'available';
      if (manual) say('You are using the latest version.'); return 'latest';
    } catch { if (manual) say('Could not check for updates. Check your internet connection.'); return 'error'; }
  }
  if (kind === 'web' && 'serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) webReady(); hadController = true; });
    const tick = () => webCheck(false); setInterval(tick, 3600e3); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tick(); });
  }

  /* the new APK is downloaded and installed from inside the app (native ApkUpdater plugin); a browser is only the fallback */
  async function androidInstall(url) {
    const N = window.PKNative;
    if (N) {   // native app: Kotlin downloads the APK and opens Android's installer
      if (offline(true)) return;
      window.PKUpdateProgress = (d, t) => say(t > 0 ? 'Downloading the update… ' + Math.round(100 * d / t) + '%' : 'Downloading the update…');
      window.PKUpdateState = m => say(m);
      say('Downloading the update…'); N.installUpdate(url); return;
    }
    const AU = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.ApkUpdater;
    if (!AU) { (window.PKNative ? window.PKNative.openUrl(url) : window.open(url, '_system')); return; }
    if (offline(true)) return;
    try {
      if (!(await AU.canInstall()).allowed) { say('Allow Sutrapix to install updates in the next screen, come back and tap Update now again.'); await AU.openSettings(); return; }
      say('Downloading the update…');
      const h = await AU.addListener('progress', e => { if (e.total > 0) say('Downloading the update… ' + Math.round(100 * e.done / e.total) + '%'); });
      try { await AU.download({ url }); } finally { try { h.remove(); } catch { } }
      say('Installing…'); await AU.install();
    } catch (e) { say('Could not update inside the app: ' + String((e && e.message) || e).slice(0, 80)); }
  }

  /* ---------- Android: newest release on GitHub ---------- */
  async function androidCheck(manual) {
    if (offline(manual)) return 'offline';
    const repo = CFG.repo; if (!/^[\w.-]+\/[\w.-]+$/.test(repo || '')) { if (manual) say('No update source is set up.'); return 'none'; }
    try {
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 12000);
      const r = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, signal: ctl.signal }); clearTimeout(to);
      if (r.status === 404) { if (manual) say('You are using the latest version.'); return 'latest'; }
      if (!r.ok) throw new Error(r.status);
      const j = await r.json(), ver = String(j.tag_name || '').replace(/^v/i, ''), cur = (P && P.version()) || CFG.version;
      if (!newer(ver, cur)) { if (manual) say('You are using the latest version (' + cur + ').'); return 'latest'; }
      if (!manual && LS('pk-skip-ver') === ver) return 'skipped';
      const apk = (j.assets || []).find(a => /\.apk$/i.test(a.name)), url = apk ? apk.browser_download_url : j.html_url;
      banner('Sutrapix ' + ver + ' is available (you have ' + cur + ').', [{ label: apk ? 'Update now' : 'Open release', primary: true, run: () => apk ? androidInstall(url) : (window.PKNative ? window.PKNative.openUrl(url) : window.open(url, '_system')) }, { label: 'Skip', run: () => LS('pk-skip-ver', ver) }, { label: 'Later' }]);
      return 'available';
    } catch { if (manual) say('Could not check for updates. Check your internet connection.'); return 'error'; }
  }

  /* ---------- desktop: handled by the app itself ---------- */
  async function desktopCheck() { if (offline(true)) return 'offline'; try { await window.pkDesktop.checkUpdates(); } catch { say('Could not check for updates.'); } return 'done'; }

  const check = manual => kind === 'android' ? androidCheck(!!manual) : kind === 'desktop' ? desktopCheck() : webCheck(!!manual);
  window.PKUpdate = { check, mode: kind === 'android' ? 'GitHub releases' : kind === 'desktop' ? 'Built-in updater' : 'Automatic' };
  if (kind === 'android') setTimeout(() => androidCheck(false), 8000);
})();
