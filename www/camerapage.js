/* Camera: its own tab and page. Live camera on the page, photos kept for this visit,
   and one tap to send any photo to passport, background, touch-up, PDF, or the device. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s), h = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };
  const shots = []; let page, live, handle = null, grid, camBox, startBtn, count;

  const ACTIONS = [
    ['Passport photo', 'bgs', 'bs-passport'], ['New background', 'bgs', 'bs-library'], ['Touch up', 'bgs', 'bs-beauty'], ['Make PDF', 'img', 'pdf'], ['Compress', 'img', 'compress'],
  ];
  function send(sec, tool, files) { hidePage(); window.__pkGo(sec); try { selectTool(tool); } catch (e) { } addFiles(files); scrollTo(0, 0); PKNotify.ok(files.length + ' photo(s) sent', 'Choose your options, then press the button below.', { ms: 4500 }); }

  function stopCam() { if (handle && handle.stop) handle.stop(); handle = null; }
  function startCam() {
    if (handle) return;
    handle = {}; startBtn.hidden = true; camBox.hidden = false;
    PKCamera.open({ container: camBox, multi: true, guide: true, title: 'Camera', handle, onShot: f => { shots.push({ f, url: URL.createObjectURL(f) }); draw(); }, onClose: () => { handle = null; camBox.hidden = true; startBtn.hidden = false; camBox.textContent = ''; } });
  }
  function draw() {
    grid.textContent = ''; count.textContent = shots.length ? shots.length + ' photo' + (shots.length > 1 ? 's' : '') + ' from this visit' : '';
    if (!shots.length) { grid.append(h('p', 'cp-empty', 'No photos yet. Start the camera and tap the round button to take one. Your photos stay on this device.')); return; }
    shots.forEach((s, i) => {
      const card = h('div', 'cp-card'), img = h('img'); img.src = s.url; img.alt = 'Photo ' + (i + 1);
      const row = h('div', 'cp-acts');
      const ed = h('button', 'cp-b cp-edit', 'Edit photo'); ed.type = 'button'; ed.style.cssText = 'background:#d9691a;color:#fff;font-weight:700;border-color:#d9691a';
      ed.onclick = async () => { const f = await PKEdit.open(s.f); if (f) { URL.revokeObjectURL(s.url); s.f = f; s.url = URL.createObjectURL(f); draw(); PKNotify.ok('Photo edited', 'Saved in this list. Use Save to device to keep it.', { ms: 3500 }); } };
      row.append(ed);
      ACTIONS.forEach(([n, sec, tool]) => { const b = h('button', 'cp-b', n); b.type = 'button'; b.onclick = () => send(sec, tool, [s.f]); row.append(b); });
      const sv = h('button', 'cp-b cp-save', 'Save to device'); sv.type = 'button'; sv.onclick = async () => { const r = await Platform.save(s.f, s.f.name, { tool: 'camera' }); if (r.ok) PKSaved(s.f.name, s.f.size, r); else if (!r.canceled) PKNotify.fail('Could not save ' + s.f.name, r.error || '', { help: PKNotify.explain(r.error, 'save') }); };
      const rm = h('button', 'cp-b cp-del', 'Delete'); rm.type = 'button'; rm.onclick = () => { URL.revokeObjectURL(s.url); shots.splice(i, 1); draw(); };
      row.append(sv, rm); card.append(img, row); grid.append(card);
    });
    const all = h('button', 'cp-all', 'Passport sheet from all ' + shots.length + ' photos'); all.type = 'button'; all.onclick = () => send('bgs', 'bs-camsheet', shots.map(s => s.f)); grid.prepend(all);
  }
  function build() {
    page = h('section'); page.id = 'camera'; page.hidden = true; page.setAttribute('aria-label', 'Camera');
    const hero = h('div', 'cp-hero'); hero.append(h('h2', '', 'Camera'), h('p', '', 'Take photos here, then send any of them to a passport photo, a new background, touch-up or a PDF. Nothing is uploaded.'));
    startBtn = h('button', 'cp-start', 'Start camera'); startBtn.type = 'button'; startBtn.onclick = startCam;
    camBox = h('div', 'cp-cam'); camBox.hidden = true; count = h('h3'); grid = h('div', 'cp-grid');
    const pick = h('button', 'cp-b', 'Use the phone camera app instead'); pick.type = 'button'; pick.onclick = async () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.setAttribute('capture', 'environment'); i.multiple = true; i.onchange = () => { [...i.files].forEach(f => shots.push({ f, url: URL.createObjectURL(f) })); draw(); }; i.click(); };
    page.append(hero, startBtn, camBox, pick, count, grid, Object.assign(h('p', 'cp-credit'), { textContent: 'Designed and developed by I3 Mitrakosh Infotech Private Limited' }));
    $('.layout').before(page); draw();
  }
  function showPage() {
    const home = $('#home'); if (home) home.hidden = true; document.body.classList.remove('on-home');
    document.body.classList.add('on-cam'); page.hidden = false; document.querySelectorAll('.tab.on').forEach(b => b.classList.remove('on')); if (tab) tab.classList.add('on'); scrollTo(0, 0);
  }
  function hidePage() { stopCam(); document.body.classList.remove('on-cam'); if (page) page.hidden = true; if (tab) tab.classList.remove('on'); }
  let tab;
  addEventListener('DOMContentLoaded', () => {
    if (typeof TOOLS === 'undefined' || !window.pkGo || !window.PKCamera) return;
    build();
    const go = window.pkGo; window.__pkGo = go;
    window.pkGo = s => { if (s === 'cam') { showPage(); return; } hidePage(); return go(s); };
    const tabs = $('.tabs');
    if (tabs) { tab = h('button', 'tab', 'Camera'); tab.type = 'button'; tab.onclick = showPage; const first = tabs.querySelector('[data-sec="pdf"]'); tabs.insertBefore(tab, first || null); }
    document.querySelectorAll('.tab[data-sec]').forEach(b => b.addEventListener('click', hidePage));
    const h1 = $('header h1'); if (h1) h1.addEventListener('click', hidePage);
    window.pkCamera = showPage;
  });
})();
