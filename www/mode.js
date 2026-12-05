'use strict';
/* Online / Offline mode, chosen in Settings.
   Auto    : works fully on this device; uses the internet only for update checks and anonymous stats when it is there.
   Online  : as Auto, and tools may also download better models the first time they need them (kept for offline use afterwards).
   Offline : nothing is ever sent or downloaded. Only what is already inside the app or saved on this device is used. */
(function () {
  const KEY = 'pk-mode', LS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { } return null; };
  const OK = ['auto', 'online', 'offline'], subs = [];
  const get = () => { const v = LS(KEY); return OK.includes(v) ? v : 'auto'; };
  window.PKMode = {
    get, list: [['auto', 'Automatic', 'Works on this device. Checks for updates when the internet is there.'], ['online', 'Online', 'Also downloads the high-quality background model the first time it is needed (about 44 MB). It is kept for offline use afterwards.'], ['offline', 'Offline', 'Nothing is downloaded or sent. Only what is built in or already saved on this device is used.']],
    set(v) { if (!OK.includes(v)) return; LS(KEY, v); subs.forEach(f => { try { f(v); } catch { } }); },
    /** may the app talk to the internet at all (updates, stats)? */
    net() { return get() !== 'offline'; },
    /** may a tool download an extra model or library? */
    download() { return get() === 'online' && navigator.onLine !== false; },
    on(f) { subs.push(f); }
  };
})();
