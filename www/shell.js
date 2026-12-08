/* App shell: settings, history, save-location chip, status bar, phone bottom navigation, back-button handling,
   keyboard shortcuts, files opened from the OS, pinned + recent tools. Uses Platform / Modal / Preview only. */
(function () {
  'use strict';
  const P = window.Platform, $$ = (s, r = document) => r.querySelector(s);
  const h = (t, p, ...k) => { const e = document.createElement(t); for (const a in p || {}) { const v = p[a]; if (v == null || v === false) continue; if (a === 'class') e.className = v; else if (a.startsWith('on')) e.addEventListener(a.slice(2), v); else e.setAttribute(a, v); } for (const c of k.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c))); return e; };
  const LS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { } return null; };
  const J = (k, d) => { try { return JSON.parse(LS(k) || 'null') || d; } catch { return d; } };
  const say = m => typeof toast === 'function' ? toast(m) : 0;
  const HS = () => typeof S !== 'undefined';
  const fmt = n => n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
  const ago = t => { const s = (Date.now() - t) / 1000; return s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + ' min ago' : s < 86400 ? Math.floor(s / 3600) + ' h ago' : new Date(t).toLocaleDateString(); };

  /* ---------- results: Preview + Save + Save all ---------- */
  async function saveOne(r, btn) {
    const old = btn && btn.textContent; if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    let res; try { res = await P.save(r.blob, r.name, { tool: HS() && S.tool && S.tool.id }); } catch (e) { res = { ok: false, error: e.message }; }
    if (btn) { btn.disabled = false; btn.textContent = old; }
    if (res.ok && window.PK) PK.download(HS() && S.tool && S.tool.id);
    if (res.ok) { r.savedAt = res.where; updateSaved(r, res); notifySaved(r.name, r.blob.size, res); }
    else if (res.canceled) PKNotify.info('Not saved', 'You closed the save window, so nothing was written.');
    else PKNotify.fail('Could not save ' + r.name, res.error || 'The device did not accept the file.', { help: PKNotify.explain(res.error, 'save'), actions: [['Try again', () => saveOne(r, btn)], ['Change save location', () => openSettings()]] });
    return res;
  }
  const notifySaved = (name, size, res) => PKNotify.ok('Saved ' + name, fmt(size), { where: res.where, actions: res.path && P.caps.reveal ? [['Show in folder', () => P.reveal(res.path)]] : [] });
  window.PKSaved = notifySaved;
  function updateSaved(r, res) { if (r.card) { let n = r.card.querySelector('.saved'); if (!n) { n = h('small', { class: 'saved' }); r.card.querySelector('.meta').append(n); } n.replaceChildren('Saved to ' + res.where + ' ', res.path && P.caps.reveal ? h('button', { class: 'linkbtn', type: 'button', onclick: () => P.reveal(res.path) }, 'Show in folder') : ''); } }
  let saving = false;
  async function saveAll() { if (saving) return; saving = true; try { await saveEach(); } finally { saving = false; } }
  async function saveEach() { const items = (HS() ? S.results : []).filter(r => r.blob); let ok = 0, where = ''; for (const r of items) { const x = await saveOne(r); if (x.ok) { ok++; where = x.where; } else if (x.canceled) break; } if (ok > 1) PKNotify.ok(ok + ' files saved', '', { where }); }
  window.PKUI = { preview: r => Preview.open(r.blob, r.name, { onSave: () => saveOne(r) }), save: saveOne, saveAll, settings: openSettings, history: openHistory };

  /* ---------- settings ---------- */
  function openSettings() {
    const s = P.settings.get(), body = h('div', { class: 'pk-form' }), modes = { ask: 'Ask me every time (Save As…)', folder: P.kind === 'android' ? 'Save to Documents/Sutrapix' : 'Always save to my chosen folder', downloads: P.kind === 'desktop' ? 'Downloads/Sutrapix' : 'Browser downloads folder' };
    if (P.kind === 'android') modes.ask = 'Choose each time (share sheet: Drive, Files, WhatsApp…)';
    const m = Modal.open({ title: 'Settings', body, wide: true });
    async function fillBg() { const t = document.getElementById('pk-bgai'); if (!t) return; const saved = window.BGAI ? await BGAI.hqSaved() : false, md = PKMode.get(); t.textContent = saved ? 'high quality, saved on this device (works offline)' : md === 'online' ? 'built-in now; the high-quality one downloads the first time you remove a background' : 'built-in (switch to Online to use the high-quality one)'; const g = document.getElementById('pk-bgai-get'), d = document.getElementById('pk-bgai-del'); if (g) g.hidden = saved || md === 'offline'; if (d) d.hidden = !saved; }
    const draw = () => { const c = P.settings.get(); body.replaceChildren(
      h('section', {}, h('h3', {}, 'Where files are saved'), P.caps.saveModes.map(k => h('label', { class: 'pk-radio' }, h('input', { type: 'radio', name: 'sm', value: k, checked: c.saveMode === k ? '' : null, onchange: () => { P.settings.set({ saveMode: k }); draw(); refresh(); } }), h('span', {}, modes[k]))),
        h('p', { class: 'pk-note' }, 'Now: ', h('b', {}, P.saveLabel())),
        P.caps.chooseFolder ? h('div', { class: 'pk-row' }, h('button', { class: 'btn', type: 'button', onclick: async () => { const p = await P.chooseFolder(); if (p) { draw(); refresh(); say('Save folder: ' + p); } } }, P.kind === 'desktop' ? 'Choose folder…' : 'Choose folder…'), P.kind === 'desktop' && c.saveDir ? h('code', {}, c.saveDir) : null) : null,
        P.kind === 'android' ? h('p', { class: 'pk-note' }, 'Files go to your phone’s Documents/Sutrapix folder. If Android refuses storage access, Sutrapix opens the share sheet so nothing is lost.') : null,
        P.kind === 'web' && !P.caps.chooseFolder ? h('p', { class: 'pk-note' }, 'This browser saves to its normal downloads folder. Chrome and Edge can also pick a folder.') : null),
      h('section', {}, h('h3', {}, 'Appearance'), h('div', { class: 'pk-row' }, ['auto', 'light', 'dark'].map(t => h('button', { class: 'btn sm' + ((LS('pk-theme') || 'auto') === t ? ' primary' : ''), type: 'button', onclick: () => { if (t === 'auto') { try { localStorage.removeItem('pk-theme'); } catch { } delete document.documentElement.dataset.theme; } else { LS('pk-theme', t); document.documentElement.dataset.theme = t; } draw(); } }, t[0].toUpperCase() + t.slice(1))))),
      h('section', {}, h('h3', {}, 'Online / Offline'), (window.PKMode ? PKMode.list : []).map(([k, name, why]) => h('label', { class: 'pk-radio' }, h('input', { type: 'radio', name: 'net', value: k, checked: PKMode.get() === k ? '' : null, onchange: () => { PKMode.set(k); say(name + ' mode'); draw(); } }), h('span', {}, h('b', {}, name), ' · ', why))),
        h('p', { class: 'pk-note' }, 'Background remover model: ', h('b', { id: 'pk-bgai' }, 'checking…')),
        h('div', { class: 'pk-row' }, h('button', { class: 'btn sm', type: 'button', id: 'pk-bgai-get', onclick: async e => { const b = e.currentTarget; b.disabled = true; try { if (navigator.onLine === false) throw new Error('offline'); await BGAI.fetchHq(); say('High-quality model saved on this device.'); } catch { say('Could not download the model. Check your internet connection.'); } draw(); } }, 'Download high-quality model (44 MB)'), h('button', { class: 'btn sm', type: 'button', id: 'pk-bgai-del', onclick: async () => { await BGAI.removeHq(); say('High-quality model removed.'); draw(); } }, 'Remove saved model'))),
      h('section', {}, h('h3', {}, 'Privacy'), h('button', { class: 'btn', type: 'button', onclick: () => window.PK && PK.privacy() }, 'Anonymous stats…'), h('p', { class: 'pk-note' }, 'Your files are processed on this device and never uploaded.')),
      h('section', {}, h('h3', {}, 'Shortcuts'), h('p', { class: 'pk-note' }, P.kind === 'android' ? 'Back button: closes a dialog, then returns to the tool list.' : 'Ctrl/⌘+O open files · Ctrl/⌘+S save results · Ctrl/⌘+K search · Ctrl/⌘+, settings · Ctrl/⌘+H history · Esc close')),
      h('section', {}, h('h3', {}, 'Updates'), h('p', { class: 'pk-note' }, 'Version ', h('b', {}, P.version()), ' · ', window.PKUpdate ? window.PKUpdate.mode : 'Automatic', ' · checked automatically'), h('div', { class: 'pk-row' }, h('button', { class: 'btn', type: 'button', onclick: async e => { const b = e.currentTarget; b.disabled = true; b.textContent = 'Checking…'; try { await (window.PKUpdate ? PKUpdate.check(true) : 0); } finally { b.disabled = false; b.textContent = 'Check for updates'; } } }, 'Check for updates'))),
      h('section', {}, h('h3', {}, 'About'), h('p', { class: 'pk-note' }, 'Sutrapix ' + P.version() + ' · ' + ({ desktop: 'Desktop app', android: P.isTablet() ? 'Android tablet app' : 'Android app', web: 'Website' }[P.kind]) + ''), h('p', { class: 'pk-note' }, 'Designed and developed by I3 Mitrakosh Infotech Private Limited'))); fillBg(); };
    draw();
  }

  /* ---------- history ---------- */
  function openHistory() {
    const list = P.history.list(), body = h('div', { class: 'pk-hist' });
    const m = Modal.open({ title: 'Recent files', sub: 'Names only. Files are never stored by Sutrapix.', body, wide: true, actions: [list.length ? h('button', { class: 'btn sm', type: 'button', onclick: () => { P.history.clear(); m.close(); say('History cleared'); } }, 'Clear') : null] });
    body.append(list.length ? h('ul', {}, list.map(x => h('li', {}, h('div', {}, h('b', {}, x.name), h('small', {}, fmt(x.size) + ' · ' + ago(x.t) + (x.where ? ' · ' + x.where : ''))), x.path && P.caps.reveal ? h('button', { class: 'btn sm', type: 'button', onclick: () => P.reveal(x.path) }, 'Show in folder') : null))) : h('p', { class: 'empty' }, 'Nothing saved yet.'));
  }

  /* ---------- header buttons, status bar, bottom nav ---------- */
  const hdr = $$('header');
  const gear = h('button', { id: 'settings', type: 'button', 'aria-label': 'Settings', title: 'Settings (Ctrl+,)', onclick: openSettings }, h('span', { 'aria-hidden': 'true' }, '⚙'));
  const clock = h('button', { id: 'hist', type: 'button', 'aria-label': 'Recent files', title: 'Recent files (Ctrl+H)', onclick: openHistory }, h('span', { 'aria-hidden': 'true' }, '⏲'));
  const th = $$('#theme'); if (th) { th.before(clock, gear); } else hdr.append(clock, gear);

  const sb = h('footer', { id: 'statusbar' }, h('span', { class: 'sb-brand' }, 'Sutrapix'), h('span', { class: 'sb-sp' }), h('button', { id: 'sb-save', class: 'linkbtn', type: 'button', onclick: openSettings }), h('span', { class: 'sb-v' }, 'v' + P.version()));
  document.body.append(sb);
  const refresh = () => { const t = 'Saves to: ' + P.saveLabel(); $$('#sb-save').textContent = t; const c = $$('#save-chip'); if (c) c.textContent = t + ' · Change'; };
  (P.ready || Promise.resolve()).then(refresh);

  const resHead = $$('#res-head');
  if (resHead) { resHead.append(h('button', { id: 'save-chip', class: 'linkbtn', type: 'button', onclick: openSettings }), h('button', { id: 'saveall', class: 'ghost', type: 'button', hidden: '', onclick: saveAll }, 'Save all')); refresh(); }
  const _rr = window.renderResults; if (_rr) window.renderResults = function () { const r = _rr.apply(this, arguments); const n = (HS() ? S.results : []).filter(x => x.blob).length; const b = $$('#saveall'); if (b) b.hidden = n < 2; return r; };

  const NAV = [['img', 'Images', 'M4 5h16v14H4zM4 15l4-4 4 4 3-3 5 5'], ['pdf', 'PDF', 'M6 3h9l4 4v14H6zM14 3v5h5'], ['more', 'Quick', 'M13 2 4 14h7l-1 8 9-12h-7z'], ['suite', 'Suite', 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z']];
  const icon = d => { const NS = 'http://www.w3.org/2000/svg', v = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); for (const [k, x] of Object.entries({ viewBox: '0 0 24 24', width: 22, height: 22, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) v.setAttribute(k, x); p.setAttribute('d', d); v.append(p); return v; };
  const bn = h('nav', { id: 'bottomnav', 'aria-label': 'Sections' }, NAV.map(([k, l, d]) => h('button', { 'data-sec': k, type: 'button', onclick: () => { P.haptic(); setSection(k); } }, icon(d), h('span', {}, l))), h('button', { type: 'button', onclick: openSettings }, h('span', { class: 'ic', 'aria-hidden': 'true' }, '⚙'), h('span', {}, 'Settings')));
  document.body.append(bn);
  const markNav = () => bn.querySelectorAll('[data-sec]').forEach(b => b.classList.toggle('on', HS() && b.dataset.sec === S.section));
  const _ss = window.setSection; if (_ss) window.setSection = function () { const r = _ss.apply(this, arguments); markNav(); return r; }; markNav();

  /* ---------- pins + recent tools ---------- */
  const pins = () => J('pk-pins', []), recents = () => J('pk-recent', []);
  const toolBy = id => (typeof TOOLS !== 'undefined' ? TOOLS : []).find(t => t.id === id);
  const go = id => { const t = toolBy(id); if (!t) return; const sec = t.section === 'both' ? (S.section === 'pdf' ? 'pdf' : 'img') : t.section; if (S.section !== sec) setSection(sec); selectTool(id); };
  const _st = window.selectTool; if (_st) window.selectTool = function (id) { const r = _st.apply(this, arguments); const rc = [id, ...recents().filter(x => x !== id)].slice(0, 8); LS('pk-recent', JSON.stringify(rc)); drawPin(); return r; };
  const title = $$('#tool-title'), pin = h('button', { id: 'pin', type: 'button', class: 'pinbtn', 'aria-label': 'Pin this tool', onclick: () => { const id = S.tool && S.tool.id; if (!id) return; const p = pins(); const n = p.includes(id) ? p.filter(x => x !== id) : [id, ...p].slice(0, 12); LS('pk-pins', JSON.stringify(n)); drawPin(); say(n.includes(id) ? 'Pinned to the home screen' : 'Unpinned'); } });
  if (title) title.after(pin);
  function drawPin() { const on = S.tool && pins().includes(S.tool.id); pin.textContent = on ? '★ Pinned' : '☆ Pin'; pin.classList.toggle('on', !!on); }
  function drawQuick() { const cat = $$('#catalog'); if (!cat || cat.hidden) return; cat.querySelector('.quickrow')?.remove(); const ids = [...pins(), ...recents().filter(x => !pins().includes(x))].filter(toolBy).slice(0, 10); if (!ids.length) return; const p = pins();
    cat.prepend(h('div', { class: 'quickrow' }, h('b', {}, p.length ? '★ Pinned & recent' : 'Recent'), h('div', {}, ids.map(id => h('button', { class: 'chipbtn', type: 'button', onclick: () => go(id) }, (p.includes(id) ? '★ ' : '') + (toolBy(id).title || toolBy(id).name)))))); }
  const _sc = window.showCatalog; if (_sc) window.showCatalog = function () { const r = _sc.apply(this, arguments); drawQuick(); return r; };


  /* ---------- upload-size band: jump straight to the sizes forms and portals ask for ---------- */
  const SIZE_SETS = { img: [['q-sig-10-20', 'Signature 10\u201320 KB'], ['q-20kb', '20 KB'], ['q-30-100kb', '30\u2013100 KB'], ['q-100kb', '100 KB']], pdf: [['c-20', '20 KB'], ['c-50', '50 KB'], ['c-100', '100 KB'], ['c-200', '200 KB'], ['c-500', '500 KB']] };
  let bandSeen = false;
  function drawBand() {
    const cat = $$('#catalog'); if (!cat || cat.hidden) return; cat.querySelector('.sizeband')?.remove();
    const key = S.section === 'img' ? 'img' : (S.section === 'pdf' || S.section === 'suite') ? 'pdf' : ''; const set = (SIZE_SETS[key] || []).filter(([id]) => toolBy(id)); if (!set.length) return;
    const band = h('div', { class: 'sizeband' + (bandSeen ? '' : ' intro') }, h('div', {}, h('strong', {}, 'Need an exact upload size?'), h('small', {}, key === 'img' ? 'Pick the limit your form or portal asks for.' : 'Compress a PDF to the limit your portal asks for.')),
      h('div', { class: 'sizes' }, set.map(([id, l], i) => h('button', { class: 'sizechip', type: 'button', style: '--i:' + i, onclick: () => go(id) }, l))));
    bandSeen = true; const intro = cat.querySelector('.catintro'); (intro || cat.firstChild) && (intro ? intro.after(band) : cat.prepend(band));
  }
  const _sc2 = window.showCatalog; if (_sc2) window.showCatalog = function () { const r = _sc2.apply(this, arguments); drawBand(); return r; };
  const _rc = window.renderCatalog; if (_rc) window.renderCatalog = function () { const r = _rc.apply(this, arguments); drawQuick(); drawBand(); return r; };

  /* ---------- back button, keyboard, OS file open ---------- */
  P.setBackFallback(async () => { const sbar = $$('#sidebar'); if (sbar && sbar.classList.contains('open')) { sbar.classList.remove('open'); return true; } const tv = $$('#toolview'); if (tv && !tv.hidden) { showCatalog(); return true; } return false; });
  document.addEventListener('keydown', e => {
    const k = e.ctrlKey || e.metaKey; if (!k || e.altKey) return;
    if (e.key === 'o') { e.preventDefault(); const pk = $$('#picker'); if (pk) pk.click(); }
    else if (e.key === 's') { e.preventDefault(); const rs = (S.results || []).filter(r => r.blob); if (rs.length === 1) saveOne(rs[0]); else if (rs.length) saveAll(); }
    else if (e.key === ',') { e.preventDefault(); openSettings(); } else if (e.key === 'h') { e.preventDefault(); openHistory(); }
  });
  P.onOpenFiles(files => { const f = files[0]; if (!f) return; const pdf = /\.pdf$/i.test(f.name) || f.type === 'application/pdf'; const sec = pdf || !f.type.startsWith('image/') ? 'pdf' : 'img'; if (S.section !== sec && !(sec === 'pdf' && ['pdf', 'suite'].includes(S.section))) setSection(sec); addFiles(files); say(files.length + ' file(s) opened. Pick a tool.'); });
  P.onMenu(cmd => { if (cmd.startsWith('toast:')) say(cmd.slice(6)); else if (cmd === 'settings') openSettings(); else if (cmd === 'history') openHistory(); else if (cmd === 'privacy') window.PK && PK.privacy(); else if (cmd.startsWith('go:')) { const k = cmd.slice(3); if (['img', 'pdf', 'more', 'suite'].includes(k)) setSection(k); } else if (cmd === 'save') { const rs = (S.results || []).filter(r => r.blob); if (rs.length) saveAll(); } });
  /* drop files anywhere on the window */
  addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  addEventListener('drop', e => { if (e.target.closest && e.target.closest('#drop')) return; if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); const tv = $$('#toolview'); if (tv && tv.hidden) { say('Pick a tool first, then drop your files'); return; } addFiles(e.dataTransfer.files); } });
  addEventListener('resize', () => { document.documentElement.dataset.w = innerWidth < 760 ? 's' : innerWidth < 1100 ? 'm' : 'l'; }); document.documentElement.dataset.w = innerWidth < 760 ? 's' : innerWidth < 1100 ? 'm' : 'l';
})();
