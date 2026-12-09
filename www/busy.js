/* Progress screen: whenever the app is working (processing, downloading a component, preparing a save) it says so,
   with what is happening, how far along it is, and how long it has been. Keeps a phone from looking frozen. */
(function () {
  'use strict';
  let box, title, detail, bar, time, depth = 0, t0 = 0, timer = 0, showT = 0;
  const h = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  function build() {
    if (box && box.isConnected) return;
    box = h('div', 'pk-busy'); box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-live', 'polite'); box.setAttribute('aria-label', 'Working');
    const card = h('div', 'pk-busy-card'); title = h('b', '', 'Working…'); detail = h('span', 'pk-busy-d', ''); time = h('small', '', '');
    const track = h('div', 'pk-busy-track'); bar = h('i'); track.append(bar);
    card.append(h('div', 'pk-spin'), title, detail, track, time); box.append(card); document.body.append(box);
  }
  function paint() { build(); const s = Math.round((Date.now() - t0) / 1000); time.textContent = s >= 4 ? s + ' s. Large files can take a while on a phone. Please keep the app open.' : ''; }
  const api = {
    start(t, d, o) {
      depth++; if (depth > 1) { api.set(null, d || null, t); return; }
      t0 = Date.now(); build(); title.textContent = t || 'Working…'; detail.textContent = d || ''; bar.style.width = '0'; box.classList.remove('ind'); box.classList.add('ind'); time.textContent = '';
      clearTimeout(showT); const show = () => { build(); box.classList.add('on'); document.body.classList.add('pk-busy-on'); paint(); timer = setInterval(paint, 1000); };
      if (o && o.delay) showT = setTimeout(show, o.delay); else show();
      return new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));   /* lets the screen paint before heavy work starts */
    },
    set(pct, d, t) {
      if (!box) return; if (t) title.textContent = t; if (d != null) detail.textContent = d;
      if (pct != null) { box.classList.remove('ind'); bar.style.width = Math.max(2, Math.min(100, pct)) + '%'; }
    },
    end() { depth = Math.max(0, depth - 1); if (depth) return; clearTimeout(showT); clearInterval(timer); if (box) box.classList.remove('on'); document.body.classList.remove('pk-busy-on'); },
    reset() { depth = 1; api.end(); }
  };
  window.PKBusy = api;
})();
