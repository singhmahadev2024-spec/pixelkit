'use strict';
/* PDF tools tab. Uses vendored pdf-lib (edit/build) and pdf.js (render/read text). 100% offline. */
var PL = new Proxy({}, { get: (_, k) => PDFLib[k] }); // pdf-lib loads on demand

/* ---------- helpers ---------- */
const isPdfFile = f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
const bytesOf = async f => new Uint8Array(await f.arrayBuffer());
const loadDoc = async f => PL.PDFDocument.load(await bytesOf(f), { ignoreEncryption: true });
const openJs = async (f, password) => pdfjsLib.getDocument({ data: await bytesOf(f), password }).promise;
const pdfBlob = bytes => new Blob([bytes], { type: 'application/pdf' });
const LATIN = /^[\x09\x0A\x0D\x20-\x7E\xA0-\xFF]*$/;
const MM = 72 / 25.4;
const PAGE_SIZES = { a4: [595.28, 841.89], a3: [841.89, 1190.55], a5: [419.53, 595.28], letter: [612, 792], legal: [612, 1008] };
const hexRgb = h => { const n = parseInt(h.slice(1), 16); return PL.rgb((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };

function parseRanges(str, n) {
  str = (str || '').trim().toLowerCase();
  if (!str || str === 'all') return [...Array(n).keys()];
  const out = [];
  for (const part of str.split(/[,;\s]+/).filter(Boolean)) {
    const r = part.replace(/last/g, String(n)); let m;
    if ((m = r.match(/^(\d*)-(\d*)$/))) {
      const a = m[1] ? +m[1] : 1, b = m[2] ? +m[2] : n, st = a <= b ? 1 : -1;
      for (let i = a; st > 0 ? i <= b : i >= b; i += st) if (i >= 1 && i <= n) out.push(i - 1);
    } else if (/^\d+$/.test(r) && +r >= 1 && +r <= n) out.push(+r - 1);
  }
  return out;
}
const resampleC = (c, s) => resample(c, c.width * s, c.height * s);
async function renderPage(doc, n, scale) {
  const p = await doc.getPage(n), vp = p.getViewport({ scale }), base = p.getViewport({ scale: 1 });
  const c = mk(vp.width, vp.height), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  await p.render({ canvasContext: x, viewport: vp }).promise;
  return { c, w: base.width, h: base.height };
}
async function pdfFromCanvases(items, q) {
  const pages = [];
  for (const it of items) {
    const jpeg = new Uint8Array(await (await blobOf(flatten(it.c), 'image/jpeg', q)).arrayBuffer());
    pages.push({ jpeg, w: it.c.width, h: it.c.height, pw: it.w, ph: it.h, x: 0, y: 0, dw: it.w, dh: it.h });
  }
  return Lib.buildPdf(pages);
}
/** Rasterise a PDF and shrink it until it fits `kb` (text becomes image, but always works). */
async function compressToKb(file, kb, prog = () => { }) {
  const target = kb * 1024;
  if (file.size <= target) return file.slice(0, file.size, 'application/pdf'); // already small enough
  const doc = await openJs(file), n = doc.numPages;
  // render once at a sharp 2.4x (about 170 dpi), then scale down only as far as needed to keep a good JPEG quality
  const MAXS = 2.4, full = [];
  for (let i = 1; i <= n; i++) { full.push(await renderPage(doc, i, MAXS)); prog(i / n * .5); await tick(); }
  const cache = new Map(), at = s => { const k = s.toFixed(3); if (!cache.has(k)) cache.set(k, full.map(it => ({ ...it, c: s >= .999 ? it.c : resampleC(it.c, s) }))); return cache.get(k); };
  const r = await Lib.fitEncode(async (s, q) => { await tick(); return pdfFromCanvases(at(s), q); }, target, { smax: 1, smin: .12, qGood: .74, qHi: .93 });
  return r.blob;
}
async function extractPages(src, idx) {
  const out = await PL.PDFDocument.create();
  (await out.copyPages(src, idx)).forEach(p => out.addPage(p));
  return pdfBlob(await out.save());
}
/** a PDF with an /Encrypt entry in its trailer needs a password before most tools can read it */
async function isLocked(f) {
  try { const t = new TextDecoder('latin1').decode(new Uint8Array(await f.slice(Math.max(0, f.size - 4096)).arrayBuffer())); return /\/Encrypt\s+\d+\s+\d+\s+R|\/Encrypt\s*<</.test(t) || /\/Encrypt\b/.test(new TextDecoder('latin1').decode(new Uint8Array(await f.slice(0, 2048).arrayBuffer()))); } catch { return false; }
}
/** Run fn for every PDF in the list, collecting results; failures become text cards. */
async function each(files, prog, fn, allowLocked) {
  const pdfs = files.filter(isPdfFile);
  if (!pdfs.length) throw new Error('Add at least one PDF file');
  const out = [];
  for (let i = 0; i < pdfs.length; i++) {
    prog(i / pdfs.length); await tick();
    try { if (!allowLocked && await isLocked(pdfs[i])) throw new Error('This PDF is password-protected. Open "Unlock PDF" first, enter the password, then use the unlocked copy here'); out.push(...[].concat(await fn(pdfs[i], i))); } catch (e) { console.error(e); out.push({ text: pdfs[i].name + ': failed (' + (e.message || e) + ')' }); }
  }
  return out;
}
const outPdf = (f, suffix, blob) => ({ blob, name: baseName(f) + suffix + '.pdf', before: f.size });
async function drawLabel(doc, page, text, o) {
  const th = (o.rot || 0) * Math.PI / 180, cos = Math.cos(th), sin = Math.sin(th);
  const place = (w, h) => { const ox = o.center ? -w / 2 : 0, oy = o.center ? -h / 2 : 0; return { x: o.x + ox * cos - oy * sin, y: o.y + ox * sin + oy * cos }; };
  if (LATIN.test(text)) {
    const w = o.font.widthOfTextAtSize(text, o.size), p = place(w, o.size * .7);
    page.drawText(text, { ...p, size: o.size, font: o.font, color: hexRgb(o.hex), opacity: o.opacity, rotate: PL.degrees(o.rot || 0) });
  } else { // non-Latin scripts: render with the system font, embed as image
    const k = 4, m = mk(10, 10).getContext('2d'), fnt = `${o.size * k}px system-ui,"Noto Sans",sans-serif`;
    m.font = fnt;
    const cv = mk(Math.ceil(m.measureText(text).width) + 8 * k, o.size * k * 1.5), cx = cv.getContext('2d');
    cx.font = fnt; cx.fillStyle = o.hex; cx.textBaseline = 'middle'; cx.fillText(text, 4 * k, cv.height / 2);
    const img = await doc.embedPng(new Uint8Array(await (await blobOf(cv, 'image/png')).arrayBuffer()));
    const w = cv.width / k, h = cv.height / k;
    page.drawImage(img, { ...place(w, h), width: w, height: h, opacity: o.opacity, rotate: PL.degrees(o.rot || 0) });
  }
}
function placeImage(out, img, iw, ih, mode) {
  let pw, ph, dw, dh, x, y;
  if (mode === 'fit') { pw = dw = iw * .75; ph = dh = ih * .75; x = y = 0; } else {
    const sz = PAGE_SIZES.a4, m = 36; [pw, ph] = iw > ih ? [sz[1], sz[0]] : sz;
    const s = Math.min((pw - 2 * m) / iw, (ph - 2 * m) / ih); dw = iw * s; dh = ih * s; x = (pw - dw) / 2; y = (ph - dh) / 2;
  }
  out.addPage([pw, ph]).drawImage(img, { x, y, width: dw, height: dh });
}
async function embedCanvas(out, c, q = .9) { return out.embedJpg(new Uint8Array(await (await blobOf(flatten(c), 'image/jpeg', q)).arrayBuffer())); }

/* ---------- shared fields ---------- */
const pagesField = (def = '', label = 'Pages (e.g. 1-3,5,last; blank = all)') => ({ k: 'pages', label, type: 'text', def });
const note = label => ({ k: 'note' + label.length, label, type: 'note' });
const sizePresets = [['0', 'Custom'], ['20', '20 KB'], ['25', '25 KB'], ['30', '30 KB'], ['40', '40 KB'], ['50', '50 KB'], ['100', '100 KB'], ['150', '150 KB'], ['200', '200 KB'], ['250', '250 KB'], ['300', '300 KB'], ['400', '400 KB'], ['500', '500 KB'], ['1024', '1 MB'], ['2048', '2 MB'], ['3072', '3 MB'], ['4096', '4 MB'], ['5120', '5 MB'], ['10240', '10 MB']];
const kbPreset = { k: 'preset', label: 'Common sizes', type: 'select', def: '0', options: sizePresets, apply: (v, set) => { if (+v) set('kb', +v); } };
const regionFields = (def) => [
  { k: 'rx', label: 'Left edge (% of page width)', type: 'number', def: def[0], min: 0, max: 100, step: 'any' },
  { k: 'ry', label: 'Top edge (% of page height)', type: 'number', def: def[1], min: 0, max: 100, step: 'any' },
  { k: 'rw', label: 'Width (%)', type: 'number', def: def[2], min: 1, max: 100, step: 'any' },
  { k: 'rh', label: 'Height (%)', type: 'number', def: def[3], min: 1, max: 100, step: 'any' }];
const posOptions = [['bl', 'Bottom left'], ['bc', 'Bottom centre'], ['br', 'Bottom right'], ['tl', 'Top left'], ['tc', 'Top centre'], ['tr', 'Top right']];

/* ---------- tools ---------- */
const PDF_TOOLS = [];
const add = t => PDF_TOOLS.push({ section: 'pdf', ...t });

/* Compress & resize */
add({
  id: 'p-compress', group: 'Compress & Resize', name: 'Compress / Resize PDF to KB', desc: 'Shrink a PDF to the exact KB or MB a portal asks for.',
  fields: [kbPreset, { k: 'kb', label: 'Target size (KB)', type: 'number', def: 200, min: 5, hide: o => o.mode === 'keep' },
    { k: 'mode', label: 'Method', type: 'select', def: 'smart', options: [['smart', 'Exact size, keep text selectable (recommended)'], ['target', 'Exact size (pages are re-rendered as images)'], ['keep', 'Keep text selectable (light clean-up, may not shrink much)']] },
    note('Exact size mode works on scanned pages and photos best. Text stays visible but is no longer selectable.')],
  dynamic: async files => {
    const f = files[0]; if (!f) return []; const kb = Math.round(f.size / 1024);
    if (!S.kbTouched && kb > 600) S.o.kb = Math.max(200, Math.round(kb * .5 / 100) * 100);
    const now = +S.o.kb || 200;
    return [{ k: 'note-pdfkb', type: 'note', label: 'Your PDF is ' + (kb >= 1024 ? (kb / 1024).toFixed(1) + ' MB' : kb + ' KB') + '. ' + (now < kb * .1 ? 'Squeezing it to ' + now + ' KB will make pages look soft. Raise the number for sharper pages.' : 'This target keeps pages readable.') }];
  },
  async run(files, o, prog) {
    return each(files, prog, async f => {
      if (o.mode === 'keep') return outPdf(f, '_optimised', pdfBlob(await (await loadDoc(f)).save({ useObjectStreams: true })));
      if (o.mode === 'smart') return compressTool(f, +o.kb, p => prog(p));
      return outPdf(f, '_' + o.kb + 'KB', await compressToKb(f, +o.kb, p => prog(p)));
    });
  }
});
add({
  id: 'p-enlarge', group: 'Compress & Resize', name: 'Increase PDF Size', desc: 'Make a PDF bigger (e.g. at least 100 KB, 500 KB or 1 MB) for forms that need a minimum.',
  fields: [{ ...kbPreset, def: '100' }, { k: 'kb', label: 'Minimum size (KB)', type: 'number', def: 100, min: 1 }],
  async run(files, o, prog) {
    return each(files, prog, async f => {
      const doc = await loadDoc(f), target = o.kb * 1024;
      let bytes = await doc.save({ useObjectStreams: false });
      if (bytes.length < target) { // padding object adds a little overhead, so the result lands just above the minimum
        doc.context.register(doc.context.stream(new Uint8Array(target - bytes.length)));
        bytes = await doc.save({ useObjectStreams: false });
      }
      return outPdf(f, '_' + o.kb + 'KB', pdfBlob(bytes));
    });
  }
});

/* Merge & split */
add({
  id: 'p-merge', group: 'Merge & Split', name: 'Merge PDFs (and images)', desc: 'Join PDFs and photos into one file. Use ‹ › on a file to change the order. Optionally compress the result to an exact size.',
  fields: [{ k: 'imgpage', label: 'Image page size', type: 'select', def: 'a4', options: [['a4', 'A4 with margin'], ['fit', 'Same as image']] },
    { k: 'kb', label: 'Compress result to (KB, 0 = off)', type: 'number', def: 0, min: 0 }],
  async run(files, o, prog) {
    if (!files.length) throw new Error('Add PDFs or images');
    for (const f of files.filter(isPdfFile)) if (await isLocked(f)) throw new Error(f.name + ' is password-protected. Open "Unlock PDF" first, then merge the unlocked copy');
    const out = await PL.PDFDocument.create();
    for (let i = 0; i < files.length; i++) {
      const f = files[i]; prog(i / files.length * .8); await tick();
      if (isPdfFile(f)) { const d = await loadDoc(f); (await out.copyPages(d, d.getPageIndices())).forEach(p => out.addPage(p)); } else {
        const c = await loadCanvas(f); placeImage(out, await embedCanvas(out, c), c.width, c.height, o.imgpage);
      }
    }
    let blob = pdfBlob(await out.save());
    let nt; if (+o.kb > 0) { const r = await smartCompress(blob, +o.kb, p => prog(.8 + p * .2)); blob = r.blob; nt = r.note; }
    return [{ blob, name: 'merged.pdf', before: files.reduce((a, f) => a + f.size, 0), note: nt }];
  }
});
add({
  id: 'p-split', group: 'Merge & Split', name: 'Split PDF', desc: 'Split into single pages, custom ranges, or chunks of N pages.',
  fields: [{ k: 'mode', label: 'Split by', type: 'select', def: 'each', options: [['each', 'Every page'], ['ranges', 'Custom ranges'], ['every', 'Every N pages']] },
    { k: 'ranges', label: 'Ranges (each group becomes a file), e.g. 1-3, 4, 5-8', type: 'text', def: '1-3, 4-6', hide: o => o.mode !== 'ranges', wide: true },
    { k: 'n', label: 'Pages per file', type: 'number', def: 2, min: 1, hide: o => o.mode !== 'every' }],
  async run(files, o, prog) {
    return each(files, prog, async f => {
      const src = await loadDoc(f), n = src.getPageCount(), groups = [];
      if (o.mode === 'each') for (let i = 0; i < n; i++) groups.push({ idx: [i], tag: 'p' + (i + 1) });
      else if (o.mode === 'every') for (let i = 0; i < n; i += +o.n) { const idx = []; for (let j = i; j < Math.min(n, i + +o.n); j++) idx.push(j); groups.push({ idx, tag: `p${i + 1}-${idx[idx.length - 1] + 1}` }); }
      else o.ranges.split(',').map(s => s.trim()).filter(Boolean).forEach(r => { const idx = parseRanges(r, n); if (idx.length) groups.push({ idx, tag: 'p' + r.replace(/\s/g, '') }); });
      if (!groups.length) throw new Error('No valid pages');
      const res = [];
      for (const g of groups) res.push(outPdf(f, '_' + g.tag, await extractPages(src, g.idx)));
      return res;
    });
  }
});

/* Organize */
const pagesTool = (id, name, desc, action, def) => add({
  id, group: 'Organize', name, desc,
  fields: [{ ...pagesField(def, action === 'delete' ? 'Pages to delete (e.g. 2,4-6,last)' : action === 'keep' ? 'Pages to keep, in the order you want (e.g. 3,1,2,5-8)' : 'Pages to extract (e.g. 1-3,7)'), wide: true }],
  async run(files, o, prog) {
    return each(files, prog, async f => {
      const src = await loadDoc(f), n = src.getPageCount(), sel = parseRanges(o.pages, n);
      let idx = action === 'delete' ? [...Array(n).keys()].filter(i => !sel.includes(i)) : sel;
      if (!sel.length) throw new Error('Enter at least one valid page number');
      if (!idx.length) throw new Error('That would remove every page');
      return outPdf(f, action === 'delete' ? '_deleted' : action === 'keep' ? '_reordered' : '_extract', await extractPages(src, idx));
    });
  }
});
pagesTool('p-delete', 'Delete PDF pages', 'Remove the pages you do not need.', 'delete', '2');
pagesTool('p-reorder', 'Rearrange PDF pages', 'Type the new page order. Pages you leave out are dropped.', 'keep', '2,1');
pagesTool('p-extract', 'Extract pages', 'Pull selected pages into a new PDF.', 'extract', '1-2');
add({
  id: 'p-rotate', group: 'Organize', name: 'Rotate PDF', desc: 'Turn pages the right way up.',
  fields: [{ k: 'ang', label: 'Rotate', type: 'select', def: '90', options: [['90', '90° right'], ['270', '90° left'], ['180', '180°']] }, pagesField()],
  async run(files, o, prog) {
    return each(files, prog, async f => {
      const d = await loadDoc(f), pages = d.getPages();
      parseRanges(o.pages, pages.length).forEach(i => pages[i].setRotation(PL.degrees((pages[i].getRotation().angle + +o.ang) % 360)));
      return outPdf(f, '_rotated', pdfBlob(await d.save()));
    });
  }
});
add({
  id: 'p-crop', group: 'Organize', name: 'Crop PDF margins', desc: 'Trim the edges of every page (millimetres).',
  fields: [{ k: 't', label: 'Trim top (mm)', type: 'number', def: 10, min: 0, step: 'any' }, { k: 'b', label: 'Trim bottom (mm)', type: 'number', def: 10, min: 0, step: 'any' },
    { k: 'l', label: 'Trim left (mm)', type: 'number', def: 10, min: 0, step: 'any' }, { k: 'r', label: 'Trim right (mm)', type: 'number', def: 10, min: 0, step: 'any' }, pagesField('', 'Pages (blank = all, or e.g. 3 for a single page)')],
  async run(files, o, prog) {
    return each(files, prog, async f => {
      const d = await loadDoc(f), pages = d.getPages();
      parseRanges(o.pages, pages.length).forEach(i => {
        const p = pages[i], { x, y, width, height } = p.getMediaBox();
        const nx = x + o.l * MM, ny = y + o.b * MM, nw = width - (+o.l + +o.r) * MM, nh = height - (+o.t + +o.b) * MM;
        if (nw < 20 || nh < 20) throw new Error('Trim is larger than the page');
        p.setCropBox(nx, ny, nw, nh); p.setMediaBox(nx, ny, nw, nh);
      });
      return outPdf(f, '_cropped', pdfBlob(await d.save()));
    });
  }
});
add({
  id: 'p-size', group: 'Organize', name: 'Change page size (A4, Letter...)', desc: 'Make every page the same size, scaling content to fit.',
  fields: [{ k: 'size', label: 'Page size', type: 'select', def: 'a4', options: [['a4', 'A4'], ['letter', 'Letter'], ['legal', 'Legal'], ['a3', 'A3'], ['a5', 'A5']] },
    { k: 'orient', label: 'Orientation', type: 'select', def: 'auto', options: [['auto', 'Match each page'], ['p', 'Portrait'], ['l', 'Landscape']] }],
  async run(files, o, prog) {
    return each(files, prog, async f => {
      const src = await loadDoc(f), out = await PL.PDFDocument.create(), emb = await out.embedPdf(src, src.getPageIndices());
      emb.forEach(ep => {
        let [W, H] = PAGE_SIZES[o.size];
        const land = o.orient === 'auto' ? ep.width > ep.height : o.orient === 'l';
        if (land) [W, H] = [H, W];
        const s = Math.min(W / ep.width, H / ep.height);
        out.addPage([W, H]).drawPage(ep, { x: (W - ep.width * s) / 2, y: (H - ep.height * s) / 2, width: ep.width * s, height: ep.height * s });
      });
      return outPdf(f, '_' + o.size, pdfBlob(await out.save()));
    });
  }
});
add({
  id: 'p-nup', group: 'Organize', name: 'Multiple pages per sheet', desc: 'Put 2, 4, 6 or 9 pages on one sheet to save paper.',
  fields: [{ k: 'n', label: 'Pages per sheet', type: 'select', def: '4', options: [['2', '2'], ['4', '4'], ['6', '6'], ['9', '9']] },
    { k: 'size', label: 'Sheet', type: 'select', def: 'a4', options: [['a4', 'A4'], ['letter', 'Letter'], ['a3', 'A3']] },
    { k: 'land', label: 'Landscape sheet', type: 'checkbox', def: false }, { k: 'border', label: 'Draw thin border', type: 'checkbox', def: true }],
  async run(files, o, prog) {
    return each(files, prog, async f => {
      const n = +o.n, grid = { 2: [1, 2], 4: [2, 2], 6: [2, 3], 9: [3, 3] }[n];
      let [cols, rows] = grid; if (o.land) [cols, rows] = [grid[1], grid[0]];
      let [W, H] = PAGE_SIZES[o.size]; if (o.land) [W, H] = [H, W];
      const src = await loadDoc(f), out = await PL.PDFDocument.create(), emb = await out.embedPdf(src, src.getPageIndices());
      const g = 10, cw = (W - g * (cols + 1)) / cols, ch = (H - g * (rows + 1)) / rows;
      for (let i = 0; i < emb.length; i += n) {
        const page = out.addPage([W, H]);
        for (let k = 0; k < n && i + k < emb.length; k++) {
          const ep = emb[i + k], s = Math.min(cw / ep.width, ch / ep.height), c = k % cols, r = Math.floor(k / cols);
          const x = g + c * (cw + g) + (cw - ep.width * s) / 2, y = H - g - (r + 1) * ch - r * g + (ch - ep.height * s) / 2;
          page.drawPage(ep, { x, y, width: ep.width * s, height: ep.height * s });
          if (o.border) page.drawRectangle({ x, y, width: ep.width * s, height: ep.height * s, borderColor: PL.rgb(.6, .6, .6), borderWidth: .5 });
        }
      }
      return outPdf(f, '_' + n + 'up', pdfBlob(await out.save()));
    });
  }
});

/* Convert from PDF */
add({
  id: 'p-jpg', group: 'Convert from PDF', name: 'PDF to JPG / PNG', desc: 'Save pages as images (select several files or pages, then download all as ZIP).',
  fields: [{ k: 'dpi', label: 'Resolution', type: 'select', def: '200', options: [['72', '72 DPI (small)'], ['110', '110 DPI'], ['150', '150 DPI'], ['200', '200 DPI'], ['300', '300 DPI (print)']] },
    { k: 'fmt', label: 'Format', type: 'select', def: 'jpg', options: [['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP (smaller)']] }, F.q, pagesField()],
  async run(files, o, prog) {
    return each(files, prog, async f => {
      const doc = await openJs(f), idx = parseRanges(o.pages, doc.numPages), res = [];
      for (let k = 0; k < idx.length; k++) {
        const { c } = await renderPage(doc, idx[k] + 1, +o.dpi / 72);
        const blob = await blobOf(o.fmt === 'jpg' ? flatten(c) : c, MIME[o.fmt], o.q / 100);
        res.push({ blob, name: `${baseName(f)}_p${String(idx[k] + 1).padStart(3, '0')}.${o.fmt}`, w: c.width, h: c.height });
        prog(k / idx.length); await tick();
      }
      return res;
    });
  }
});
add({
  id: 'p-cropimg', group: 'Convert from PDF', name: 'Crop image from PDF page', desc: 'Cut a region out of a page and save it as an image. Region is in % of the page, from the top-left.',
  fields: [{ k: 'page', label: 'Page number', type: 'number', def: 1, min: 1 }, ...regionFields([10, 10, 50, 40]),
    { k: 'dpi', label: 'Resolution', type: 'select', def: '200', options: [['110', '110 DPI'], ['150', '150 DPI'], ['200', '200 DPI'], ['300', '300 DPI']] }, F.fmt('jpg')],
  async run(files, o, prog) {
    return each(files, prog, async f => {
      const doc = await openJs(f), { c } = await renderPage(doc, Math.min(Math.max(1, +o.page), doc.numPages), +o.dpi / 72);
      const x = c.width * o.rx / 100, y = c.height * o.ry / 100, w = Math.min(c.width - x, c.width * o.rw / 100), h = Math.min(c.height - y, c.height * o.rh / 100);
      const out = mk(w, h); out.getContext('2d').drawImage(c, x, y, w, h, 0, 0, w, h);
      const blob = await blobOf(o.fmt === 'jpg' ? flatten(out) : out, MIME[o.fmt], .92);
      return { blob, name: `${baseName(f)}_crop.${o.fmt}`, w: out.width, h: out.height };
    });
  }
});
add({
  id: 'p-text', group: 'Convert from PDF', name: 'PDF to Text & word count', desc: 'Extract text and count words. Scanned pages have no text layer (OCR is not included).',
  fields: [pagesField()],
  async run(files, o, prog) {
    return each(files, prog, async f => {
      const doc = await openJs(f), idx = parseRanges(o.pages, doc.numPages);
      let text = '', empty = 0;
      for (const i of idx) {
        const tc = await (await doc.getPage(i + 1)).getTextContent();
        const pt = tc.items.map(t => t.str + (t.hasEOL ? '\n' : ' ')).join('').replace(/[ \t]+\n/g, '\n').trim();
        if (!pt) empty++;
        text += `--- Page ${i + 1} ---\n${pt}\n\n`;
      }
      const body = text.replace(/--- Page \d+ ---/g, ''), words = (body.match(/\S+/g) || []).length;
      return [{ blob: new Blob([text], { type: 'text/plain' }), name: baseName(f) + '.txt', before: f.size },
        { text: `${f.name}\n${idx.length} page(s)  |  ${words} words  |  ${body.replace(/\s/g, '').length} characters (no spaces)${empty ? `\n${empty} page(s) have no text layer (scanned images)` : ''}` }];
    });
  }
});
add({
  id: 'p-bw', group: 'Convert from PDF', name: 'PDF to Black & White / Contrast', desc: 'Grayscale, pure black & white, or brighten faded scans. Pages become images.',
  fields: [{ k: 'mode', label: 'Mode', type: 'select', def: 'gray', options: [['gray', 'Grayscale'], ['bw', 'Pure black & white'], ['fix', 'Brighten / sharpen only']] },
    { k: 'br', label: 'Brightness', type: 'range', min: 60, max: 180, def: 105 }, { k: 'ct', label: 'Contrast', type: 'range', min: 60, max: 250, def: 130 },
    { k: 'th', label: 'B&W threshold', type: 'range', min: 60, max: 220, def: 150, hide: o => o.mode !== 'bw' },
    { k: 'dpi', label: 'Resolution', type: 'select', def: '150', options: [['110', '110 DPI'], ['150', '150 DPI'], ['200', '200 DPI']] }, pagesField()],
  async run(files, o, prog) {
    return each(files, prog, async f => {
      const doc = await openJs(f), idx = parseRanges(o.pages, doc.numPages), items = [];
      for (let k = 0; k < idx.length; k++) {
        const r = await renderWithText(doc, idx[k] + 1, +o.dpi / 72), c = mk(r.c.width, r.c.height), x = c.getContext('2d');
        x.filter = `brightness(${o.br}%) contrast(${o.ct}%)${o.mode === 'fix' ? '' : ' grayscale(1)'}`; x.drawImage(r.c, 0, 0); x.filter = 'none';
        if (o.mode === 'bw') { const d = x.getImageData(0, 0, c.width, c.height), p = d.data; for (let i = 0; i < p.length; i += 4) p[i] = p[i + 1] = p[i + 2] = p[i] > o.th ? 255 : 0; x.putImageData(d, 0, 0); }
        items.push({ c, w: r.w, h: r.h, text: r.text }); prog(k / idx.length); await tick();
      }
      return outPdf(f, '_' + o.mode, await buildRasterPdf(items, .85));
    });
  }
});
add({
  id: 'p-unlock', group: 'Convert from PDF', name: 'Unlock PDF (needs password)', desc: 'Open a password-protected PDF you own and save an unlocked copy. Pages become images.',
  fields: [{ k: 'pw', label: 'Password', type: 'password', def: '' }, { k: 'dpi', label: 'Resolution', type: 'select', def: '150', options: [['110', '110 DPI'], ['150', '150 DPI'], ['200', '200 DPI']] }],
  async run(files, o, prog) {
    return each(files, prog, async f => {
      const doc = await openJs(f, o.pw || undefined), items = [];
      for (let i = 1; i <= doc.numPages; i++) { const r = await renderWithText(doc, i, +o.dpi / 72); items.push({ ...r, c: r.c }); prog(i / doc.numPages); await tick(); }
      return outPdf(f, '_unlocked', await buildRasterPdf(items, .94));
    }, true);
  }
});

/* Convert to PDF */
add({
  id: 'p-text2pdf', group: 'Convert to PDF', name: 'Text to PDF', desc: 'Type or paste text and get a PDF. Hindi and other scripts work too (rendered with your device font).', noFiles: true,
  fields: [{ k: 'text', label: 'Text', type: 'textarea', def: '', wide: true },
    { k: 'size', label: 'Page size', type: 'select', def: 'a4', options: [['a4', 'A4'], ['letter', 'Letter'], ['a5', 'A5'], ['legal', 'Legal']] },
    { k: 'font', label: 'Font (English text)', type: 'select', def: 'Helvetica', options: [['Helvetica', 'Sans'], ['TimesRoman', 'Serif'], ['Courier', 'Monospace']] },
    { k: 'fs', label: 'Font size (pt)', type: 'number', def: 12, min: 6, max: 48 }, { k: 'mm', label: 'Margin (mm)', type: 'number', def: 20, min: 5 }],
  async run(files, o) {
    const text = (o.text || '').replace(/\r/g, '');
    if (!text.trim()) throw new Error('Type or paste some text first');
    const [W, H] = PAGE_SIZES[o.size], m = o.mm * MM, fs = +o.fs, lh = fs * 1.35;
    if (LATIN.test(text)) {
      const out = await PL.PDFDocument.create(), font = await out.embedFont(PL.StandardFonts[o.font]);
      let page = out.addPage([W, H]), y = H - m - fs;
      const wrap = line => { const words = line.split(' '), res = []; let cur = ''; for (const w of words) { const t = cur ? cur + ' ' + w : w; if (font.widthOfTextAtSize(t, fs) > W - 2 * m && cur) { res.push(cur); cur = w; } else cur = t; } res.push(cur); return res; };
      for (const para of text.split('\n')) for (const ln of wrap(para.replace(/\t/g, '    '))) {
        if (y < m) { page = out.addPage([W, H]); y = H - m - fs; }
        page.drawText(ln, { x: m, y, size: fs, font }); y -= lh;
      }
      return [{ blob: pdfBlob(await out.save()), name: 'text.pdf' }];
    }
    const k = 2, items = [], ff = `${fs * k}px system-ui,"Noto Sans","Noto Sans Devanagari",sans-serif`;
    const probe = mk(10, 10).getContext('2d'); probe.font = ff;
    const lines = []; for (const para of text.split('\n')) { let cur = ''; for (const ch of para) { if (probe.measureText(cur + ch).width > (W - 2 * m) * k && cur) { lines.push(cur); cur = ch; } else cur += ch; } lines.push(cur); }
    const per = Math.max(1, Math.floor((H - 2 * m) / lh));
    for (let i = 0; i < lines.length; i += per) {
      const c = mk(W * k, H * k), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#000'; x.font = ff; x.textBaseline = 'top';
      lines.slice(i, i + per).forEach((ln, j) => x.fillText(ln, m * k, (m + j * lh) * k));
      items.push({ c, w: W, h: H });
    }
    return [{ blob: await pdfFromCanvases(items, .9), name: 'text.pdf' }];
  }
});

/* Edit, sign & fill */
add({
  id: 'p-text-add', group: 'Edit, Sign & Fill', name: 'Add text to PDF', desc: 'Type text anywhere on chosen pages (names, dates, notes).',
  fields: [{ k: 'text', label: 'Text', type: 'text', def: 'Sample text', wide: true }, pagesField('1', 'Pages'),
    { k: 'x', label: 'Left (% of width)', type: 'range', min: 0, max: 100, def: 10 }, { k: 'y', label: 'From bottom (% of height)', type: 'range', min: 0, max: 100, def: 90 },
    { k: 'size', label: 'Font size (pt)', type: 'number', def: 14, min: 4 }, { k: 'color', label: 'Colour', type: 'color', def: '#000000' }],
  async run(files, o, prog) {
    return each(files, prog, async f => {
      const d = await loadDoc(f), font = await d.embedFont(PL.StandardFonts.Helvetica), pages = d.getPages();
      for (const i of parseRanges(o.pages, pages.length)) { const { width, height } = pages[i].getSize(); await drawLabel(d, pages[i], o.text, { x: width * o.x / 100, y: height * o.y / 100, size: +o.size, hex: o.color, opacity: 1, font }); }
      return outPdf(f, '_text', pdfBlob(await d.save()));
    });
  }
});
add({
  id: 'p-sign', group: 'Edit, Sign & Fill', name: 'Sign PDF / Add image', desc: 'Draw, type or upload a signature, logo or stamp and place it on pages.',
  fields: [{ k: 'mode', label: 'Signature source', type: 'select', def: 'draw', options: [['draw', 'Draw it'], ['type', 'Type it'], ['upload', 'Upload image / logo']] },
    { k: 'pad', label: 'Draw your signature', type: 'pad', def: '', hide: o => o.mode !== 'draw', wide: true },
    { k: 'typed', label: 'Your name', type: 'text', def: '', hide: o => o.mode !== 'type' },
    { k: 'img', label: 'Image (PNG with transparent background works best)', type: 'file', accept: 'image/*', def: null, hide: o => o.mode !== 'upload' },
    pagesField('last', 'Pages (e.g. last, 1, 1-3, all)'),
    { k: 'x', label: 'Left (% of width)', type: 'range', min: 0, max: 100, def: 60 }, { k: 'y', label: 'From bottom (% of height)', type: 'range', min: 0, max: 100, def: 8 },
    { k: 'w', label: 'Width (% of page)', type: 'range', min: 5, max: 80, def: 25 }, { k: 'op', label: 'Opacity', type: 'range', min: 10, max: 100, def: 100 }],
  async run(files, o, prog) {
    let c;
    if (o.mode === 'draw') { if (!o.pad) throw new Error('Draw your signature first'); const im = new Image(); im.src = o.pad; await im.decode(); c = mk(im.width, im.height); c.getContext('2d').drawImage(im, 0, 0); } else if (o.mode === 'type') {
      if (!o.typed.trim()) throw new Error('Type your name first');
      const fnt = '96px "Segoe Script","Brush Script MT","Snell Roundhand","Lucida Handwriting","Noto Sans Devanagari",cursive', m = mk(10, 10).getContext('2d'); m.font = fnt;
      c = mk(Math.ceil(m.measureText(o.typed).width) + 40, 150); const x = c.getContext('2d'); x.font = fnt; x.fillStyle = '#1a237e'; x.textBaseline = 'middle'; x.fillText(o.typed, 20, 75);
    } else { if (!o.img) throw new Error('Choose an image first'); c = await loadCanvas(o.img); }
    const png = new Uint8Array(await (await blobOf(c, 'image/png')).arrayBuffer());
    return each(files, prog, async f => {
      const d = await loadDoc(f), img = await d.embedPng(png), pages = d.getPages();
      for (const i of parseRanges(o.pages, pages.length)) {
        const { width, height } = pages[i].getSize(), w = width * o.w / 100, h = w * c.height / c.width;
        pages[i].drawImage(img, { x: width * o.x / 100, y: height * o.y / 100, width: w, height: h, opacity: o.op / 100 });
      }
      return outPdf(f, '_signed', pdfBlob(await d.save()));
    });
  }
});
add({
  id: 'p-form', group: 'Edit, Sign & Fill', name: 'Fill PDF form', desc: 'Add a PDF with fillable fields. The fields appear below for you to type into.',
  fields: [{ k: 'flatten', label: 'Flatten (make filled fields non-editable)', type: 'checkbox', def: false }],
  async dynamic(files) {
    const f = files.find(isPdfFile); if (!f) return [note('Add a PDF to see its fillable fields.')];
    const fields = (await loadDoc(f)).getForm().getFields(), out = [];
    fields.forEach(fl => {
      const k = 'f:' + fl.getName(), label = fl.getName();
      if (fl instanceof PL.PDFTextField) out.push({ k, label, type: 'text', def: fl.getText() || '' });
      else if (fl instanceof PL.PDFCheckBox) out.push({ k, label, type: 'checkbox', def: fl.isChecked() });
      else if (fl instanceof PL.PDFDropdown || fl instanceof PL.PDFRadioGroup || fl instanceof PL.PDFOptionList) out.push({ k, label, type: 'select', def: '', options: [['', '(unchanged)'], ...fl.getOptions().map(v => [v, v])] });
    });
    return out.length ? out : [note('No fillable fields were found in this PDF. Use "Add text to PDF" instead.')];
  },
  async run(files, o, prog) {
    return each(files.slice(0, 1), prog, async f => {
      const d = await loadDoc(f), form = d.getForm();
      form.getFields().forEach(fl => {
        const k = 'f:' + fl.getName(); if (!(k in o)) return; const v = o[k];
        if (fl instanceof PL.PDFTextField) fl.setText(v); else if (fl instanceof PL.PDFCheckBox) v ? fl.check() : fl.uncheck();
        else if (v && (fl instanceof PL.PDFDropdown || fl instanceof PL.PDFRadioGroup || fl instanceof PL.PDFOptionList)) fl.select(v);
      });
      if (o.flatten) form.flatten();
      return outPdf(f, '_filled', pdfBlob(await d.save()));
    });
  }
});
add({
  id: 'p-highlight', group: 'Edit, Sign & Fill', name: 'Highlight words', desc: 'Highlight every occurrence of the words you list (works on PDFs with a text layer).',
  fields: [{ k: 'words', label: 'Words or phrases, separated by commas', type: 'text', def: '', wide: true }, { k: 'color', label: 'Colour', type: 'color', def: '#ffeb3b' }, pagesField()],
  async run(files, o, prog) {
    const terms = o.words.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    if (!terms.length) throw new Error('Enter at least one word');
    return each(files, prog, async f => {
      const js = await openJs(f), d = await loadDoc(f), pages = d.getPages(); let hits = 0;
      for (const i of parseRanges(o.pages, pages.length)) {
        const tc = await (await js.getPage(i + 1)).getTextContent();
        for (const it of tc.items) {
          const s = it.str.toLowerCase(); if (!s) continue;
          for (const t of terms) for (let at = s.indexOf(t); at !== -1; at = s.indexOf(t, at + 1)) {
            const h = Math.abs(it.transform[3]) || it.height || 10;
            pages[i].drawRectangle({ x: it.transform[4] + it.width * at / s.length, y: it.transform[5] - h * .2, width: it.width * t.length / s.length, height: h * 1.1, color: hexRgb(o.color), opacity: .45, blendMode: PL.BlendMode.Multiply });
            hits++;
          }
        }
      }
      return [outPdf(f, '_highlighted', pdfBlob(await d.save())), { text: `${f.name}: ${hits} match(es) highlighted` }];
    });
  }
});
add({
  id: 'p-redact', group: 'Edit, Sign & Fill', name: 'Redact (black out area)', desc: 'Permanently blacks out a region. Redacted pages become images, so the hidden text cannot be recovered. Region is in % of the page, from the top-left.',
  fields: [pagesField('1', 'Pages to redact'), ...regionFields([10, 10, 40, 8]), { k: 'color', label: 'Fill colour', type: 'color', def: '#000000' }],
  async run(files, o, prog) {
    return each(files, prog, async f => {
      const js = await openJs(f), src = await loadDoc(f), out = await PL.PDFDocument.create(), n = src.getPageCount(), sel = parseRanges(o.pages, n);
      for (let i = 0; i < n; i++) {
        if (!sel.includes(i)) { const [p] = await out.copyPages(src, [i]); out.addPage(p); continue; }
        const r = await renderPage(js, i + 1, 200 / 72), x = r.c.getContext('2d');
        x.fillStyle = o.color; x.fillRect(r.c.width * o.rx / 100, r.c.height * o.ry / 100, r.c.width * o.rw / 100, r.c.height * o.rh / 100);
        const img = await embedCanvas(out, r.c, .9); out.addPage([r.w, r.h]).drawImage(img, { x: 0, y: 0, width: r.w, height: r.h });
        prog(i / n); await tick();
      }
      return outPdf(f, '_redacted', pdfBlob(await out.save()));
    });
  }
});

/* Stamp & number */
add({
  id: 'p-number', group: 'Stamp & Number', name: 'Page numbers / Bates numbering', desc: 'Number pages, or stamp Bates numbers (continuing across all files you add).',
  fields: [{ k: 'mode', label: 'Type', type: 'select', def: 'page', options: [['page', 'Page numbers'], ['bates', 'Bates numbering']] },
    { k: 'fmt', label: 'Text ({n} = number, {total} = pages)', type: 'text', def: 'Page {n} of {total}', hide: o => o.mode !== 'page', wide: true },
    { k: 'prefix', label: 'Bates prefix', type: 'text', def: 'CASE-', hide: o => o.mode !== 'bates' }, { k: 'digits', label: 'Digits', type: 'number', def: 6, min: 1, max: 12, hide: o => o.mode !== 'bates' },
    { k: 'start', label: 'Start number', type: 'number', def: 1, min: 0 }, { k: 'pos', label: 'Position', type: 'select', def: 'bc', options: posOptions },
    { k: 'size', label: 'Font size (pt)', type: 'number', def: 11, min: 5 }, { k: 'color', label: 'Colour', type: 'color', def: '#000000' }],
  async run(files, o, prog) {
    let counter = +o.start;
    return each(files, prog, async f => {
      const d = await loadDoc(f), font = await d.embedFont(PL.StandardFonts.Helvetica), pages = d.getPages(), total = pages.length;
      pages.forEach((p, i) => {
        const { width, height } = p.getSize();
        const text = o.mode === 'bates' ? o.prefix + String(counter++).padStart(+o.digits, '0') : o.fmt.replace(/\{n\}/g, +o.start + i).replace(/\{total\}/g, total + +o.start - 1);
        const w = font.widthOfTextAtSize(text, +o.size), m = 24;
        const x = o.pos[1] === 'l' ? m : o.pos[1] === 'r' ? width - w - m : (width - w) / 2, y = o.pos[0] === 'b' ? m : height - m - +o.size;
        p.drawText(text, { x, y, size: +o.size, font, color: hexRgb(o.color) });
      });
      return outPdf(f, o.mode === 'bates' ? '_bates' : '_numbered', pdfBlob(await d.save()));
    });
  }
});
add({
  id: 'p-watermark', group: 'Stamp & Number', name: 'Watermark PDF', desc: 'Stamp text diagonally across pages.',
  fields: [{ k: 'text', label: 'Text', type: 'text', def: 'CONFIDENTIAL', wide: true }, { k: 'size', label: 'Font size (pt)', type: 'number', def: 60, min: 8 },
    { k: 'op', label: 'Opacity', type: 'range', min: 5, max: 100, def: 25 }, { k: 'rot', label: 'Rotation', type: 'range', min: -90, max: 90, def: 45 },
    { k: 'color', label: 'Colour', type: 'color', def: '#d32f2f' }, pagesField()],
  async run(files, o, prog) {
    return each(files, prog, async f => {
      const d = await loadDoc(f), font = await d.embedFont(PL.StandardFonts.HelveticaBold), pages = d.getPages();
      for (const i of parseRanges(o.pages, pages.length)) { const { width, height } = pages[i].getSize(); await drawLabel(d, pages[i], o.text, { x: width / 2, y: height / 2, size: +o.size, hex: o.color, opacity: o.op / 100, rot: +o.rot, center: true, font }); }
      return outPdf(f, '_watermarked', pdfBlob(await d.save()));
    });
  }
});

/* ---------- more PDF tools ---------- */
add({
  id: 'p-reverse', group: 'Organize', name: 'Reverse page order', desc: 'Flip the order of all pages, last page first (useful for scans done upside down).',
  fields: [],
  async run(files, o, prog) {
    return each(files, prog, async f => {
      const src = await loadDoc(f), out = await PL.PDFDocument.create(), n = src.getPageCount();
      const pages = await out.copyPages(src, [...Array(n).keys()].reverse()); pages.forEach(p => out.addPage(p));
      return outPdf(f, '_reversed', pdfBlob(await out.save()));
    });
  }
});
add({
  id: 'p-blank', group: 'Organize', name: 'Insert blank pages', desc: 'Add an empty page after every page, after chosen pages, or at the end.',
  fields: [{ k: 'where', label: 'Where', type: 'select', def: 'end', options: [['end', 'One blank page at the end'], ['every', 'After every page'], ['pick', 'After chosen pages']] }, { ...pagesField(), hide: oo => oo.where !== 'pick' }],
  async run(files, o, prog) {
    return each(files, prog, async f => {
      const d = await loadDoc(f), n = d.getPageCount(), after = new Set(o.where === 'every' ? [...Array(n).keys()] : o.where === 'pick' ? parseRanges(o.pages, n) : [n - 1]);
      for (let i = n - 1; i >= 0; i--) if (after.has(i)) { const sz = d.getPage(i).getSize(); d.insertPage(i + 1, [sz.width, sz.height]); }
      return outPdf(f, '_blank-added', pdfBlob(await d.save()));
    });
  }
});
add({
  id: 'p-meta', group: 'Protect', name: 'Edit PDF properties (title, author)', desc: 'Change or clear the title, author, subject and keywords stored inside a PDF.',
  fields: [{ k: 'title', label: 'Title', type: 'text', def: '' }, { k: 'author', label: 'Author', type: 'text', def: '' }, { k: 'subject', label: 'Subject', type: 'text', def: '' }, { k: 'kw', label: 'Keywords (comma separated)', type: 'text', def: '' },
    { k: 'clear', label: 'Remove creator and producer tags too', type: 'checkbox', def: true }],
  async run(files, o, prog) {
    return each(files, prog, async f => {
      const d = await loadDoc(f); d.setTitle(o.title || ''); d.setAuthor(o.author || ''); d.setSubject(o.subject || ''); d.setKeywords(o.kw ? o.kw.split(',').map(x => x.trim()).filter(Boolean) : []);
      if (o.clear) { d.setCreator(''); d.setProducer('Sutrapix'); }
      return outPdf(f, '_properties', pdfBlob(await d.save()));
    });
  }
});
TOOLS.push(...PDF_TOOLS);

