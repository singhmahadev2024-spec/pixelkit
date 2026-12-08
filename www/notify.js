/* Notifications: every save, load and processing result is announced clearly, on every device.
   ok() = saved / done, fail() = something did not work and stays until dismissed, info() = neutral.
   Also uses a system notification where the device allows it (desktop app, or a browser that was granted permission). */
(function () {
  'use strict';
  let box;
  const h = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };
  const host = () => { if (!box || !box.isConnected) { box = h('div', 'pk-notes'); box.setAttribute('aria-live', 'polite'); document.body.append(box); } return box; };
  const system = (title, body) => {
    try {
      if (window.PKNative && PKNative.notify) { PKNative.notify(title, body || ''); return; }
      if (document.visibilityState === 'visible' && !(window.Platform && Platform.kind === 'desktop')) return; /* the on-screen card is enough while the app is in front */
      if ('Notification' in window && Notification.permission === 'granted') new Notification(title, { body: body || '', icon: 'icon-192.png', silent: true });
    } catch (e) { }
  };
  function show(kind, title, detail, o) {
    o = o || {};
    const n = h('div', 'pk-note pk-' + kind), mark = h('span', 'pk-mark', kind === 'ok' ? '✓' : kind === 'fail' ? '!' : 'i');
    n.setAttribute('role', kind === 'fail' ? 'alert' : 'status');
    const txt = h('div', 'pk-txt'); txt.append(h('b', '', title)); if (detail) txt.append(h('span', '', detail));
    if (o.where) txt.append(h('small', '', 'Saved in: ' + o.where));
    if (o.help) txt.append(h('small', 'pk-help', o.help));
    const acts = h('div', 'pk-acts2');
    (o.actions || []).forEach(a => { const b = h('button', 'pk-act', a[0]); b.type = 'button'; b.onclick = () => { try { a[1](); } catch (e) { } if (a[2] !== false) close(); }; acts.append(b); });
    const x = h('button', 'pk-x2', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Dismiss'); x.onclick = () => close();
    n.append(mark, txt, x); if (acts.children.length) txt.append(acts);
    const b = host(); b.append(n); while (b.children.length > 3) b.firstChild.remove();
    let t; const close = () => { clearTimeout(t); n.classList.add('out'); setTimeout(() => n.remove(), 200); };
    if (kind !== 'fail') t = setTimeout(close, o.ms || (o.actions && o.actions.length ? 12000 : 7000));
    if (!(window.PKNative && kind === 'info')) system(title, detail);
    if (kind === 'ok' && window.Platform && Platform.haptic) { try { Platform.haptic(); } catch (e) { } }
    return { close };
  }
  /* turn a raw error into words a person can act on */
  const explain = (msg, what) => {
    msg = String(msg || '');
    if (/password|encrypt/i.test(msg)) return 'This file is password-protected. Unlock it first with the Unlock PDF tool.';
    if (/Could not load|Failed to fetch|NetworkError|load script|import/i.test(msg)) return 'A needed component did not load. Connect to the internet once so it can be saved on this device, then try again.';
    if (/memory|allocation|too large|Invalid array length|canvas/i.test(msg)) return 'The file is too big for this device. Try a smaller file, or fewer files at once.';
    if (/decode|corrupt|invalid|unsupported|not a valid|Failed to parse|bad/i.test(msg)) return 'The file may be damaged or in a format this tool cannot read. Try another file, or convert it first.';
    if (/permission|denied|NotAllowed|storage|quota/i.test(msg)) return 'The device blocked saving. Open Settings > Where files are saved and choose a folder, or pick "Ask me every time".';
    return what === 'save' ? 'Open Settings > Where files are saved to pick another place, then try again.' : 'Try again. If it keeps failing, try a smaller or different file.';
  };
  window.PKNotify = {
    ok: (t, d, o) => show('ok', t, d, o), fail: (t, d, o) => show('fail', t, d, o), info: (t, d, o) => show('info', t, d, o), explain,
    /* ask once, from a tap, for permission to show system notifications in the browser */
    allow: () => { try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch (e) { } },
  };
  /* anything unexpected that no tool caught still gets told to the person, once in a while */
  let last = 0;
  const unexpected = m => { m = String(m || ''); if (!m || /ResizeObserver|Script error|AbortError|cancel/i.test(m) || Date.now() - last < 6000) return; last = Date.now(); show('fail', 'Something did not work', m.slice(0, 160), { help: explain(m) }); };
  addEventListener('unhandledrejection', e => unexpected(e.reason && (e.reason.message || e.reason)));
})();
