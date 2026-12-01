'use strict';
/* Full-screen PDF editor and PPTX viewer (overlays). */
function overlay(title) {
  const root = el('div', { className: 'ov' }), bar = el('div', { className: 'ov-bar' }), body = el('div', { className: 'ov-body' });
  const close = () => { root.remove(); document.removeEventListener('keydown', onKey); if (root.onclose) root.onclose(); };
  const onKey = e => { if (e.key === 'Escape') close(); if (root.onkey) root.onkey(e); };
  document.addEventListener('keydown', onKey);
  bar.append(el('b', { textContent: title }), el('span', { className: 'grow' }));
  root.append(bar, body); document.body.append(root);
  return { root, bar, body, close };
}
const btn = (label, fn, cls = 'ghost') => el('button', { type: 'button', className: cls, textContent: label, onclick: fn });

/* ---------- PPTX viewer / presenter ---------- */
async function openViewer(file) {
  const deck = await parsePptx(file); if (!deck.slides.length) throw new Error('No slides found');
  let i = 0, cache = {}; const ov = overlay('Presentation: ' + file.name), cv = el('canvas', { className: 'slide' }), info = el('span', { className: 'muted' }), strip = el('div', { className: 'strip' });
  const draw = () => {
    const wpx = Math.min(1600, Math.round((ov.body.clientWidth - 220) * devicePixelRatio) || 1000);
    const key = i + ':' + wpx; if (!cache[key]) cache[key] = renderSlide(deck, deck.slides[i], wpx);
    const c = cache[key]; cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0); info.textContent = `Slide ${i + 1} / ${deck.slides.length}`;
    [...strip.children].forEach((t, k) => t.classList.toggle('on', k === i));
  };
  const go = n => { i = Math.min(Math.max(0, n), deck.slides.length - 1); draw(); };
  deck.slides.forEach((s, k) => { const t = renderSlide(deck, s, 180); t.className = 'thumb'; t.onclick = () => go(k); strip.append(t); });
  ov.bar.append(info, btn('‹ Prev', () => go(i - 1)), btn('Next ›', () => go(i + 1)), btn('Full screen', () => { (ov.body.requestFullscreen || ov.body.webkitRequestFullscreen || (() => { })).call(ov.body); }), btn('Close', ov.close, 'primary'));
  ov.body.append(strip, el('div', { className: 'stage' }, cv)); ov.body.classList.add('viewer');
  ov.root.onkey = e => { if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); go(i + 1); } if (['ArrowLeft', 'PageUp'].includes(e.key)) go(i - 1); };
  cv.onclick = () => go(i + 1); addEventListener('resize', draw); ov.root.onclose = () => removeEventListener('resize', draw);
  draw();
}

/* ---------- PDF editor ---------- */
async function openEditor(file, opt = {}) {
  const bytes = await bytesOf(file), js = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  const ops = {}, redo = [], delP = new Set(), blanks = {}; let pageNo = 1, scale = 1.4, tool = 'edit', info = null, items = [], base = null, color = '#d32f2f', fsz = 14, drawing = null, drag = null, input = null;
  const ov = overlay('Edit PDF: ' + file.name), cv = el('canvas', { className: 'ed-cv' }), wrap = el('div', { className: 'ed-wrap' }, cv), hint = el('span', { className: 'muted' });
  const tb = el('div', { className: 'ed-tools' }), pageLbl = el('span', { className: 'muted' });
  const TOOLSET = [['edit', 'Edit text'], ['text', 'Add text'], ['cover', 'Whiteout'], ['hl', 'Highlight'], ['draw', 'Draw'], ['img', 'Add image'], ['link', 'Add link']];
  const HINTS = { link: 'Drag a box, then type the web address it should open.', edit: 'Click any existing text to change it.', text: 'Click where the new text should go.', cover: 'Drag to white-out an area.', hl: 'Drag over text to highlight it.', draw: 'Draw freehand with mouse or finger.', img: 'Click to place an image or signature.' };
  const list = () => ops[pageNo] || (ops[pageNo] = []);
  const P = (x, y) => [x * scale, (info.h - y) * scale], inv = (cx, cy) => [cx / scale, info.h - cy / scale];

  const paint = () => {
    const x = cv.getContext('2d'); x.drawImage(base, 0, 0);
    for (const o of list()) {
      if (o.t === 'cover') { const [a, b] = P(o.x, o.y + o.h); x.fillStyle = '#fff'; x.fillRect(a, b, o.w * scale, o.h * scale); } else if (o.t === 'hl') { const [a, b] = P(o.x, o.y + o.h); x.globalCompositeOperation = 'multiply'; x.fillStyle = '#fff176'; x.fillRect(a, b, o.w * scale, o.h * scale); x.globalCompositeOperation = 'source-over'; } else if (o.t === 'text') { const [a, b] = P(o.x, o.y); x.fillStyle = o.color; x.font = `${o.size * scale}px Helvetica,Arial,"Noto Sans",sans-serif`; x.fillText(o.text, a, b); } else if (o.t === 'draw') { x.strokeStyle = o.color; x.lineWidth = 2 * scale; x.lineCap = x.lineJoin = 'round'; x.beginPath(); o.pts.forEach(([px, py], k) => { const [a, b] = P(px, py); k ? x.lineTo(a, b) : x.moveTo(a, b); }); x.stroke(); } else if (o.t === 'img') { const [a, b] = P(o.x, o.y + o.h); x.drawImage(o.el, a, b, o.w * scale, o.h * scale); }
    }
    for (const o of list()) if (o.t === 'link') { const [a, b] = P(o.x, o.y + o.h); x.strokeStyle = '#1565c0'; x.lineWidth = 2; x.strokeRect(a, b, o.w * scale, o.h * scale); x.lineWidth = 1; }
    if (delP.has(pageNo)) { x.fillStyle = 'rgba(255,255,255,.75)'; x.fillRect(0, 0, cv.width, cv.height); x.fillStyle = '#c62828'; x.font = 'bold 34px sans-serif'; x.fillText('This page will be deleted', 30, 60); }
    if (drag) { x.strokeStyle = '#4f46e5'; x.setLineDash([5, 4]); x.strokeRect(drag.x0, drag.y0, drag.x1 - drag.x0, drag.y1 - drag.y0); x.setLineDash([]); }
  };
  const load = async () => {
    const pg = await js.getPage(pageNo), vp = pg.getViewport({ scale }), b = mk(vp.width, vp.height), bx = b.getContext('2d'); bx.fillStyle = '#fff'; bx.fillRect(0, 0, b.width, b.height);
    await pg.render({ canvasContext: bx, viewport: vp }).promise; base = b; info = { w: pg.getViewport({ scale: 1 }).width, h: pg.getViewport({ scale: 1 }).height };
    cv.width = b.width; cv.height = b.height;
    const tc = await pg.getTextContent(); items = tc.items.filter(i => i.str && i.str.trim()).map(i => ({ x: i.transform[4], y: i.transform[5], sz: Math.abs(i.transform[3]) || i.height || 10, w: i.width, s: i.str }));
    pageLbl.textContent = `Page ${pageNo} / ${js.numPages}`; delBtn.textContent = delP.has(pageNo) ? 'Keep page' : 'Delete page'; paint();
  };
  const closeInput = () => { const i = input; input = null; if (i && i.parentNode) i.remove(); };
  const openInput = (cx, cy, val, size, commit) => {
    closeInput();
    const inp = input = el('input', { className: 'ed-in', value: val, type: 'text' }); inp.style.left = cx + 'px'; inp.style.top = (cy - size * scale) + 'px'; inp.style.fontSize = size * scale + 'px'; inp.style.minWidth = '120px';
    inp.style.width = Math.max(120, val.length * size * scale * .6 + 30) + 'px';
    let finished = false;
    const done = ok => { if (finished) return; finished = true; const v = inp.value; if (input === inp) closeInput(); else if (inp.parentNode) inp.remove(); if (ok && v !== val && v.trim()) commit(v); };
    inp.onkeydown = e => { if (e.key === 'Enter') done(true); if (e.key === 'Escape') { e.stopPropagation(); done(false); } }; inp.onblur = () => done(true);
    wrap.append(inp); setTimeout(() => { inp.focus(); inp.select(); }, 0);
  };
  const pt = e => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) * cv.width / b.width, (e.clientY - b.top) * cv.height / b.height]; };
  cv.addEventListener('pointerdown', async e => {
    if (!info) return; const [cx, cy] = pt(e); if (input) { closeInput(); return; }
    if (tool === 'edit') {
      const [px, py] = inv(cx, cy), hit = items.find(i => px >= i.x - 1 && px <= i.x + i.w + 1 && py >= i.y - i.sz * .25 && py <= i.y + i.sz * .95);
      if (!hit) return; const [a, b] = P(hit.x, hit.y);
      openInput(a, b, hit.s, hit.sz, v => { list().push({ t: 'cover', x: hit.x - 1, y: hit.y - hit.sz * .25, w: hit.w + 3, h: hit.sz * 1.25 }, { t: 'text', x: hit.x, y: hit.y, size: hit.sz, text: v, color: '#000000' }); redo.length = 0; paint(); });
    } else if (tool === 'text') {
      const [px, py] = inv(cx, cy); openInput(cx, cy, '', fsz, v => { list().push({ t: 'text', x: px, y: py, size: fsz, text: v, color }); paint(); });
    } else if (tool === 'img') {
      const f = el('input', { type: 'file', accept: 'image/*' }); f.onchange = async () => {
        if (!f.files[0]) return; const c = await loadCanvas(f.files[0]), [px, py] = inv(cx, cy), w = info.w * .25, h = w * c.height / c.width; list().push({ t: 'img', x: px, y: py - h, w, h, el: c }); paint();
      }; f.click();
    } else { cv.setPointerCapture(e.pointerId); if (tool === 'draw') drawing = { t: 'draw', color, pts: [inv(cx, cy)] }, list().push(drawing); else drag = { x0: cx, y0: cy, x1: cx, y1: cy }; paint(); }
  });
  cv.addEventListener('pointermove', e => { const [cx, cy] = pt(e); if (drawing) { drawing.pts.push(inv(cx, cy)); paint(); } else if (drag) { drag.x1 = cx; drag.y1 = cy; paint(); } });
  const up = () => {
    if (drawing) { drawing = null; redo.length = 0; }
    if (drag) { const [a, b] = inv(Math.min(drag.x0, drag.x1), Math.max(drag.y0, drag.y1)), w = Math.abs(drag.x1 - drag.x0) / scale, h = Math.abs(drag.y1 - drag.y0) / scale; drag = null; if (w > 2 && h > 2) { if (tool === 'link') { const u = prompt('Web address for this link (https://...)', 'https://'); if (u && u.trim().length > 8) list().push({ t: 'link', x: a, y: b, w, h, url: u.trim() }); } else list().push({ t: tool, x: a, y: b, w, h }); } }
    paint();
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);

  const toolBtns = TOOLSET.map(([id, l]) => { const b = btn(l, () => { tool = id; closeInput(); toolBtns.forEach(x => x.classList.toggle('on', x === b)); hint.textContent = HINTS[id]; cv.style.cursor = id === 'edit' || id === 'text' ? 'text' : 'crosshair'; }); b.classList.toggle('on', id === tool); return b; });
  const colorIn = el('input', { type: 'color', value: color, title: 'Colour', oninput: e => color = e.target.value }), sizeIn = el('input', { type: 'number', value: fsz, min: 6, max: 96, title: 'Font size for new text', oninput: e => fsz = +e.target.value || 14 });
  sizeIn.style.width = '60px';
  const delBtn = btn('Delete page', () => { delP.has(pageNo) ? delP.delete(pageNo) : delP.add(pageNo); if (delP.size >= js.numPages) { delP.delete(pageNo); toast('At least one page must stay'); } delBtn.textContent = delP.has(pageNo) ? 'Keep page' : 'Delete page'; paint(); }), blankBtn = btn('Add blank page after', () => { blanks[pageNo] = (blanks[pageNo] || 0) + 1; toast(`Blank page(s) after page ${pageNo}: ${blanks[pageNo]}`); });
  tb.append(...toolBtns, colorIn, sizeIn, delBtn, blankBtn, btn('Undo', () => { const l = list(); if (l.length) { const o = l.pop(); if (o.t === 'text' && l.length && l[l.length - 1].t === 'cover' && l[l.length - 1].edit !== false && o.color === '#000000') l.pop(); paint(); } }));
  const nav = async n => { if (n < 1 || n > js.numPages) return; closeInput(); pageNo = n; await load(); };
  const zoom = async d => { scale = Math.min(3, Math.max(.6, scale + d)); await load(); };
  const save = async () => {
    closeInput(); const out = await loadDoc(file), font = await out.embedFont(PL.StandardFonts.Helvetica), pages = out.getPages();
    for (const [n, l] of Object.entries(ops)) {
      const pg = pages[n - 1]; if (!pg) continue;
      for (const o of l) {
        if (o.t === 'cover') pg.drawRectangle({ x: o.x, y: o.y, width: o.w, height: o.h, color: PL.rgb(1, 1, 1) });
        else if (o.t === 'hl') pg.drawRectangle({ x: o.x, y: o.y, width: o.w, height: o.h, color: PL.rgb(1, .92, .23), opacity: .5, blendMode: PL.BlendMode.Multiply });
        else if (o.t === 'text') await drawLabel(out, pg, o.text, { x: o.x, y: o.y, size: o.size, hex: o.color, opacity: 1, font });
        else if (o.t === 'draw') { for (let k = 1; k < o.pts.length; k++) pg.drawLine({ start: { x: o.pts[k - 1][0], y: o.pts[k - 1][1] }, end: { x: o.pts[k][0], y: o.pts[k][1] }, thickness: 2, color: hexRgb(o.color), lineCap: PL.LineCapStyle.Round }); }
        else if (o.t === 'img') pg.drawImage(await embedCanvas(out, o.el, .92), { x: o.x, y: o.y, width: o.w, height: o.h });
        else if (o.t === 'link') { const ref = out.context.register(out.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [o.x, o.y, o.x + o.w, o.y + o.h], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: PL.PDFString.of(o.url) } })); const ex = pg.node.Annots(); if (ex) ex.push(ref); else pg.node.set(PL.PDFName.of('Annots'), out.context.obj([ref])); }
      }
    }
    for (let n = js.numPages; n >= 1; n--) { if (blanks[n]) { const sz = out.getPage(n - 1).getSize(); for (let k = 0; k < blanks[n]; k++) out.insertPage(n, [sz.width, sz.height]); } if (delP.has(n)) out.removePage(n - 1); }
    const blob = pdfBlob(await out.save());
    S.results = [outPdf(file, '_edited', blob)]; renderResults(); ov.close(); toast('Edited PDF is ready to download');
  };
  ov.bar.append(pageLbl, btn('‹', () => nav(pageNo - 1)), btn('›', () => nav(pageNo + 1)), btn('−', () => zoom(-.2)), btn('+', () => zoom(.2)), btn('Cancel', ov.close), btn('Save PDF', save, 'primary'));
  ov.body.append(tb, hint, wrap); ov.body.classList.add('editor'); if (opt.classic) ov.body.classList.add('classic'); hint.textContent = HINTS.edit; cv.style.cursor = 'text';
  ov.root.onkey = e => { if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); const l = list(); l.pop(); paint(); } };
  await load();
}

/* ---------- tools ---------- */
TOOLS.push({
  section: 'pdf', id: 'p-edit', group: 'Edit, Sign & Fill', name: 'Edit PDF (text, images, pages, links)', desc: 'Open the full editor: change text, add text, white-out, highlight, draw, place images or signatures, add links, and add or delete pages.',
  fields: [note('Edited text uses a standard font (Helvetica), so very custom fonts will look slightly different. Press Process to open the editor.')],
  async run(files) { const f = files.find(isPdfFile); if (!f) throw new Error('Add a PDF file'); await openEditor(f, this.opt || {}); return []; }
}, {
  section: 'pdf', id: 'p-pptview', group: 'Convert to PDF', name: 'PowerPoint viewer / presenter', desc: 'Open a .pptx and flip through the slides or present full screen, with no PowerPoint needed.',
  fields: [note('Arrow keys or click to move through slides. Charts, SmartArt and tables are not drawn.')],
  async run(files) { const f = files.find(x => /\.pptx$/i.test(x.name)); if (!f) throw new Error('Add a .pptx file'); await openViewer(f); return []; }
});
