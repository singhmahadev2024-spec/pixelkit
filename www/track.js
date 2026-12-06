/* Sutrapix anonymous usage stats client.
   - Anonymous stats are on by default (no prompt); a user can turn them off in Privacy & data.
   - Only: which tool was opened/run, how long it took, platform, app version, scrubbed error text. Never files, names or contents.
   - Events queue in localStorage while offline and flush when back online.
   Users have no upload or share feature; sharing links are an admin-panel tool only. */
(function () {
  'use strict';
  const CFG = window.PK_CONFIG || {}, LS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { } return null; };
  const cap = window.Capacitor, native = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  const platform = native ? 'android' : /Electron/i.test(navigator.userAgent) ? 'desktop' : (window.matchMedia && matchMedia('(display-mode: standalone)').matches) ? 'pwa' : 'web';
  const isHttp = /^https?:$/.test(location.protocol) && !native;
  const API = (CFG.api || (isHttp ? location.origin : '')).replace(/\/$/, '');
  const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
  const vid = LS('pk-vid') || (LS('pk-vid', rid()), LS('pk-vid')); let sid = rid();
  let notice = +LS('pk-notice') || 1, consent = (() => { try { return JSON.parse(LS('pk-consent') || 'null'); } catch { return null; } })();
  let queue = []; try { queue = JSON.parse(LS('pk-q') || '[]'); } catch { }
  const allowed = () => !!API && (!window.PKMode || PKMode.net()) && !(consent && consent.ok === false); // on by default; a user can still opt out in Privacy & data
  const saveQ = () => LS('pk-q', JSON.stringify(queue.slice(-200)));
  let timer = 0, flushing = false, fails = 0;
  const backoff = () => Math.min(300000, 2000 * 2 ** Math.min(fails, 8));
  const scrub = s => String(s || '').replace(/[\w .()\-\[\]]+\.(pdf|docx?|xlsx?|pptx?|csv|jpe?g|png|webp|gif|bmp|heic|avif|epub|txt|odt|rtf)\b/gi, '[file]').replace(/\b[A-Za-z]:\\[^\s]*|\/(?:home|Users|storage)\/[^\s]*/g, '[path]').slice(0, 300);

  function event(type, data) { if (!allowed()) return; queue.push({ type, ts: Date.now(), sid, ...data }); saveQ(); clearTimeout(timer); timer = setTimeout(flush, queue.length >= 20 ? 0 : 4000); }
  async function flush(beacon) {
    if (!allowed() || flushing || !queue.length || !navigator.onLine) return;
    const batch = queue.slice(0, 50), body = JSON.stringify({ vid, sid, platform: window.PKNative ? 'android' : platform, ver: CFG.version || '', auth: (window.PKAccount && PKAccount.token()) || undefined, events: batch });
    if (beacon && navigator.sendBeacon) { if (navigator.sendBeacon(API + '/api/track', new Blob([body], { type: 'text/plain' }))) { queue.splice(0, batch.length); saveQ(); } return; }
    flushing = true;
    try { const r = await fetch(API + '/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }); if (r.ok) fails = 0; else if (r.status >= 500 || r.status === 429) fails++; if (r.ok || (r.status >= 400 && r.status < 500 && r.status !== 429)) { queue.splice(0, batch.length); saveQ(); } }
    catch { fails++; /* server unreachable: keep the queue and retry later */ }
    flushing = false; if (queue.length && navigator.onLine) timer = setTimeout(flush, backoff());
  }
  addEventListener('online', () => flush()); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(true); });

  /* ---------- SweetAlert (lazy, vendored so it works offline) ---------- */
  let swalP; const swal = () => swalP || (swalP = new Promise((res, rej) => { if (window.Swal) return res(window.Swal); const s = document.createElement('script'); s.src = 'vendor/sweetalert2.all.min.js'; s.onload = () => res(window.Swal); s.onerror = () => { swalP = null; rej(new Error('Could not load dialog')); }; document.head.append(s); }));
  const GREEN = 'rgb(19,136,8)', SAFFRON = 'rgb(255,153,51)';
  const base = { confirmButtonColor: GREEN, cancelButtonColor: '#6b7a6d', customClass: { popup: 'pk-swal' }, buttonsStyling: true, reverseButtons: true, focusCancel: false };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- Privacy & data: tiny panel, lets a person switch anonymous stats off ---------- */
  async function privacy() {
    const S = await swal().catch(() => null); if (!S) return; const on = allowed();
    const r = await S.fire({ ...base, title: 'Privacy', showCancelButton: !!API, confirmButtonText: 'Close', cancelButtonText: on ? 'Turn off stats' : 'Turn stats back on', reverseButtons: false,
      html: `<div class="pk-left"><p>Files you process stay on this device.</p>${API ? `<p>Anonymous usage stats (which tools are used, errors, device type) are <b>${on ? 'on' : 'off'}</b>. No file names, contents or IP addresses are stored.</p>` : '<p>This copy is not connected to a server, so nothing is sent anywhere.</p>'}</div>` });
    if (r.dismiss === S.DismissReason.cancel) { consent = { ok: !on, v: notice, t: Date.now() }; LS('pk-consent', JSON.stringify(consent)); if (!consent.ok) { queue = []; saveQ(); } }
  }

  /* ---------- sessions: a visit ends when the person leaves; coming back later starts a fresh one ---------- */
  const IDLE_END = 30 * 60e3;
  let sStart = Date.now(), lastAct = Date.now(), activeMs = 0, tickAt = Date.now(), ended = false, hiddenAt = 0, sEvents = 0;
  const mark = () => { const n = Date.now(); if (n - tickAt < 15000) activeMs += n - tickAt; tickAt = n; lastAct = n; };
  const startSession = () => { sStart = Date.now(); activeMs = 0; tickAt = lastAct = sStart; ended = false; sEvents = 0; event('session_start', { path: location.pathname + location.hash.slice(0, 20), screen: screen.width + 'x' + screen.height, lang: (navigator.language || '').slice(0, 12), referrer: document.referrer ? new URL(document.referrer).hostname.slice(0, 60) : '' }); };
  const endSession = () => { if (ended) return; mark(); ended = true; event('session_end', { ms: Date.now() - sStart, active: activeMs }); flush(true); };
  ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(t => addEventListener(t, mark, { passive: true, capture: true }));
  addEventListener('pagehide', endSession);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); mark(); }
    else if (ended || (hiddenAt && Date.now() - hiddenAt > IDLE_END)) { if (!ended) endSession(); sid = rid(); startSession(); }
    else tickAt = Date.now();
  });
  /* what people tap and change (control names only, never what they type) */
  const label = el => { const t = el.closest('button,a,[role=tab],[role=button],label,summary,.card,.bio-card,.nav-btn,select,input'); if (!t) return ''; if (t.matches('input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]),textarea')) return ''; return scrub(t.getAttribute('aria-label') || t.id || t.dataset.sec || t.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40); };
  addEventListener('click', e => { try { const l = label(e.target); if (l) event('click', { detail: l, section: (window.S && S.section) || '' }); } catch { } }, { capture: true, passive: true });
  addEventListener('change', e => { try { const t = e.target; if (!t || !t.matches) return; const nm = scrub(t.getAttribute('aria-label') || t.id || t.name || t.tagName.toLowerCase()).slice(0, 30); if (t.matches('select')) event('change', { detail: nm + '=' + scrub(t.options[t.selectedIndex] ? t.options[t.selectedIndex].text : '').slice(0, 30) }); else if (t.matches('input[type=checkbox],input[type=radio]')) event('change', { detail: nm + '=' + (t.checked ? 'on' : 'off') }); else if (t.matches('input[type=file]')) event('change', { detail: nm + '=' + (t.files ? t.files.length : 0) + ' file(s)' }); } catch { } }, { capture: true, passive: true });

  window.PK = {
    setConsent: ok => { consent = { ok: !!ok, v: notice, t: Date.now() }; LS('pk-consent', JSON.stringify(consent)); if (!ok) { queue.length = 0; } }, statsOn: () => !(consent && consent.ok === false),
    ui: async () => { const S = await swal(); return { S, base, esc }; }, consent: () => allowed(),
    event: (type, data) => event(type, data), view: name => event('view', { detail: String(name).slice(0, 40) }), vid: () => vid, send: event,
    platform, api: API, privacy,
    open: (tool, section) => event('tool_open', { tool, section }),
    run: (tool, section, ok, ms, files, bytes) => event('tool_run', { tool, section, ok: ok ? 1 : 0, ms: Math.round(ms), files, bytes }),
    error: (msg, tool) => event('error', { msg: scrub(msg || 'error'), tool }),
    download: tool => event('download', { tool }), install: () => event('install', {})
  };
  addEventListener('error', e => event('error', { msg: scrub(e.message || 'script error') }));
  addEventListener('unhandledrejection', e => event('error', { msg: scrub((e.reason && e.reason.message) || String(e.reason || 'promise rejected')) }));
  addEventListener('appinstalled', () => PK.install());
  const start = () => { startSession(); event('visit', { path: location.pathname + location.hash.slice(0, 20) }); const b = document.getElementById('privacy'); if (b) b.onclick = privacy; };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
