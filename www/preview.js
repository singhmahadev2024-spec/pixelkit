/* Modal helper + file Preview (image zoom, PDF pages, text). Works the same on web, desktop and Android. */
(function () {
  'use strict';
  const h = (t, p, ...k) => { const e = document.createElement(t); for (const a in p || {}) { const v = p[a]; if (v == null || v === false) continue; if (a === 'class') e.className = v; else if (a.startsWith('on')) e.addEventListener(a.slice(2), v); else e.setAttribute(a, v); } for (const c of k.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c))); return e; };
  const fmt = n => n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';

  const Modal = {
    open({ title, sub, body, actions = [], wide, full, onClose }) {
      const prev = document.activeElement, back = h('div', { class: 'pk-modal' + (full ? ' full' : wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title || 'Dialog' });
      const close = h('button', { class: 'pk-x', type: 'button', 'aria-label': 'Close' }, '×');
      const box = h('div', { class: 'pk-box' }, h('div', { class: 'pk-head' }, h('div', { class: 'pk-title' }, h('b', {}, title || ''), sub ? h('small', {}, sub) : null), h('div', { class: 'pk-acts' }, actions, close)), h('div', { class: 'pk-body' }, body));
      const chrome = on => { try { window.PKNative && PKNative.fullscreen && PKNative.fullscreen(on); } catch (e) { } }; if (full) chrome(true);
      back.append(box); document.body.append(back); document.documentElement.classList.add('pk-lock');
      let done = false; const off = window.Platform ? Platform.onBack(() => { api.close(); return true; }) : () => { };
      const key = e => { if (e.key === 'Escape') { const all = document.querySelectorAll('.pk-modal'); if (all.length && all[all.length - 1] !== back) return; e.stopPropagation(); api.close(); } };
      const api = { el: box, body: box.querySelector('.pk-body'), close() { if (done) return; done = true; if (full) chrome(false); off(); document.removeEventListener('keydown', key, true); back.remove(); if (!document.querySelector('.pk-modal')) document.documentElement.classList.remove('pk-lock'); try { prev && prev.focus(); } catch { } onClose && onClose(); } };
      close.onclick = () => api.close(); back.addEventListener('mousedown', e => { if (e.target === back) api.close(); }); document.addEventListener('keydown', key, true);
      setTimeout(() => close.focus(), 0); return api;
    }
  };

  const Preview = {
    open(blob, name, { onSave } = {}) {
      const type = blob.type || '', ext = (name.split('.').pop() || '').toLowerCase();
      const isImg = type.startsWith('image/'), isPdf = type === 'application/pdf' || ext === 'pdf', isTxt = /^text\//.test(type) || ['txt', 'csv', 'md', 'json'].includes(ext);
      const saveBtn = onSave ? h('button', { class: 'btn', type: 'button', onclick: () => onSave() }, window.Platform && Platform.kind !== 'web' ? 'Save' : 'Download') : null;
      const body = h('div', { class: 'pv' }), pageInfo = h('span', { class: 'pv-pg' });
      const m = Modal.open({ title: name, sub: fmt(blob.size), body, full: true, actions: [pageInfo, saveBtn] });
      let url = null; const cleanups = [], prevClose = m.close; m.close = () => { url && URL.revokeObjectURL(url); cleanups.splice(0).forEach(f => { try { f(); } catch { } }); prevClose(); };
      if (isImg) {
        url = URL.createObjectURL(blob); let z = 1; const img = h('img', { src: url, alt: name, class: 'pv-img' }), stage = h('div', { class: 'pv-stage' }, img);
        const set = v => { z = Math.max(.25, Math.min(6, v)); img.style.maxWidth = z === 1 ? '100%' : 'none'; img.style.width = z === 1 ? '' : (img.naturalWidth * z) + 'px'; zl.textContent = Math.round(z * 100) + '%'; };
        const zl = h('span', { class: 'pv-z' }, '100%'); img.onload = () => { pageInfo.textContent = img.naturalWidth + ' × ' + img.naturalHeight + ' px'; };
        body.append(h('div', { class: 'pv-bar' }, h('button', { class: 'btn sm', type: 'button', onclick: () => set(z - .25) }, '−'), zl, h('button', { class: 'btn sm', type: 'button', onclick: () => set(z + .25) }, '+'), h('button', { class: 'btn sm', type: 'button', onclick: () => set(1) }, 'Fit'), h('button', { class: 'btn sm', type: 'button', onclick: () => { img.style.maxWidth = 'none'; img.style.width = img.naturalWidth + 'px'; z = 1; zl.textContent = 'actual'; } }, '1:1')), stage);
        stage.addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); set(z + (e.deltaY < 0 ? .15 : -.15)); } }, { passive: false });
      } else if (isPdf) {
        body.append(h('div', { class: 'pv-load' }, 'Loading preview…')); Preview._pdf(blob, body, pageInfo, cleanups);
      } else if (isTxt) {
        blob.text().then(t => body.replaceChildren(h('pre', { class: 'pv-txt' }, t.slice(0, 200000) + (t.length > 200000 ? '\n… (preview truncated)' : ''))));
      } else {
        body.append(h('div', { class: 'pv-none' }, h('b', {}, name), h('p', {}, 'This file type cannot be previewed inside Sutrapix. Save it and open it in the matching app.'), saveBtn ? h('button', { class: 'btn primary', type: 'button', onclick: () => onSave() }, 'Save file') : null));
      }
      return m;
    },
    async _pdf(blob, body, pageInfo, closers = []) {
      try {
        await loadLibs('pdfjs'); const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
        const wrap = h('div', { class: 'pv-pages' }); body.replaceChildren(wrap); const first = await pdf.getPage(1), v1 = first.getViewport({ scale: 1 }), width = () => Math.max(240, Math.min(960, body.clientWidth - 24));
        const slots = [], done = new Set(); pageInfo.textContent = pdf.numPages + (pdf.numPages === 1 ? ' page' : ' pages');
        const render = async n => { if (done.has(n)) return; done.add(n); const page = await pdf.getPage(n), vp = page.getViewport({ scale: 1 }), w = width(), sc = w / vp.width, dpr = Math.min(2, window.devicePixelRatio || 1), c = h('canvas'); c.width = Math.floor(vp.width * sc * dpr); c.height = Math.floor(vp.height * sc * dpr); c.style.width = w + 'px'; c.style.height = Math.floor(vp.height * sc) + 'px'; await page.render({ canvasContext: c.getContext('2d'), viewport: page.getViewport({ scale: sc * dpr }) }).promise; slots[n - 1].replaceChildren(c); slots[n - 1].style.height = ''; };
        const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { const n = +e.target.dataset.n; render(n); } }), { root: body, rootMargin: '600px 0px' }); closers.push(() => { io.disconnect(); pdf.destroy(); });
        for (let n = 1; n <= pdf.numPages; n++) { const s = h('div', { class: 'pv-page', 'data-n': n }); s.style.height = Math.floor(v1.height * width() / v1.width) + 'px'; slots.push(s); wrap.append(s); io.observe(s); }
        body.addEventListener('scroll', () => { const top = body.getBoundingClientRect().top + 80; let cur = 1; slots.forEach((s, i) => { if (s.getBoundingClientRect().top <= top) cur = i + 1; }); pageInfo.textContent = 'Page ' + cur + ' of ' + pdf.numPages; }, { passive: true });
      } catch (e) { body.replaceChildren(h('div', { class: 'pv-none' }, h('b', {}, /password/i.test(e.name + e.message) ? 'This PDF is password-protected' : 'Preview failed'), h('p', {}, /password/i.test(e.name + e.message) ? 'Remove the password first, then preview it.' : (e.message || 'Could not render this PDF.')))); }
    }
  };
  window.Modal = Modal; window.Preview = Preview;
})();
