'use strict';
/* PDF suite engine: keep-text compression, text layers, embedded images, label detection, split by size, per-page crop. */

/* ---------- text layer (so rasterised pages stay searchable / selectable) ---------- */
async function renderWithText(doc, n, scale) {
  const p = await doc.getPage(n), r = await renderPage(doc, n, scale);
  let text = [];
  if (!p.rotate) {
    const [x0, y0] = p.view, tc = await p.getTextContent();
    text = tc.items.filter(i => i.str && i.str.trim()).map(i => ({ s: i.str, x: i.transform[4] - x0, y: i.transform[5] - y0, sz: Math.hypot(i.transform[2], i.transform[3]) || 10 }));
  }
  return { ...r, text };
}
async function buildRasterPdf(items, q) {
  const out = await PL.PDFDocument.create(), font = await out.embedFont(PL.StandardFonts.Helvetica);
  for (const it of items) {
    const img = await embedCanvas(out, it.c, q), pg = out.addPage([it.w, it.h]);
    pg.drawImage(img, { x: 0, y: 0, width: it.w, height: it.h });
    for (const t of it.text || []) {
      const s = [...t.s].map(ch => /^[\x20-\x7E\xA0-\xFF]$/.test(ch) ? ch : ' ').join('');
      if (!s.trim()) continue;
      try { pg.drawText(s, { x: t.x, y: t.y, size: Math.max(1, t.sz), font, opacity: 0 }); } catch (e) { /* skip glyphs the font cannot encode */ }
    }
  }
  return pdfBlob(await out.save({ useObjectStreams: true }));
}

/* ---------- image recompression inside the PDF (text stays real text) ---------- */
const NM = s => PL.PDFName.of(s);
function a85(u8) { const out = []; let t = [], i = 0; const s = new TextDecoder('latin1').decode(u8).replace(/\s/g, ''); const end = s.indexOf('~>'); const str = end >= 0 ? s.slice(0, end) : s; for (const ch of str) { if (ch === 'z' && !t.length) { out.push(0, 0, 0, 0); continue; } t.push(ch.charCodeAt(0) - 33); if (t.length === 5) { let v = 0; for (const x of t) v = v * 85 + x; out.push(v >>> 24 & 255, v >>> 16 & 255, v >>> 8 & 255, v & 255); t = []; } } if (t.length > 1) { const n = t.length; while (t.length < 5) t.push(84); let v = 0; for (const x of t) v = v * 85 + x; const b = [v >>> 24 & 255, v >>> 16 & 255, v >>> 8 & 255, v & 255]; out.push(...b.slice(0, n - 1)); } return new Uint8Array(out); }
function ahex(u8) { const s = new TextDecoder('latin1').decode(u8).replace(/[^0-9a-fA-F]/g, ''); const o = new Uint8Array(s.length >> 1); for (let i = 0; i < o.length; i++) o[i] = parseInt(s.substr(i * 2, 2), 16); return o; }
const inflate = async u8 => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
async function shrinkImages(bytes, maxDim, q) {
  const doc = await PL.PDFDocument.load(bytes, { ignoreEncryption: true }), ctx = doc.context; let changed = 0;
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    if (!(obj instanceof PL.PDFRawStream)) continue;
    const d = obj.dict; if (String(d.get(NM('Subtype'))) !== '/Image') continue;
    if (d.get(NM('ImageMask')) && String(d.get(NM('ImageMask'))) === 'true') continue;
    const fl = d.get(NM('Filter')); let fl2 = fl instanceof PL.PDFArray ? fl.asArray().map(String) : [String(fl || '')], data = obj.contents;
    while (fl2.length > 1 && /ASCII85|ASCIIHex/.test(fl2[0])) { data = /85/.test(fl2[0]) ? a85(data) : ahex(data); fl2.shift(); }
    const fname = fl2.length === 1 ? fl2[0] : '';
    const cs = String(d.get(NM('ColorSpace')) || ''), W = +String(d.get(NM('Width'))), H = +String(d.get(NM('Height')));
    if (!W || !H || /CMYK/.test(cs) || (/Indexed|ICCBased|Separation|Lab/i.test(cs) && fname !== '/DCTDecode')) continue;
    let src;
    try {
      if (fname === '/DCTDecode') src = await createImageBitmap(new Blob([data], { type: 'image/jpeg' }));
      else if (fname === '/FlateDecode' && /DeviceRGB|DeviceGray/.test(cs) && String(d.get(NM('BitsPerComponent'))) === '8' && !d.get(NM('DecodeParms')) && W * H > 40000) {
        const raw = await inflate(data), comps = /RGB/.test(cs) ? 3 : 1;
        if (raw.length < W * H * comps) continue;
        const id = new ImageData(W, H), p = id.data;
        for (let i = 0, j = 0; i < W * H; i++) { if (comps === 3) { p[i * 4] = raw[j++]; p[i * 4 + 1] = raw[j++]; p[i * 4 + 2] = raw[j++]; } else { p[i * 4] = p[i * 4 + 1] = p[i * 4 + 2] = raw[j++]; } p[i * 4 + 3] = 255; }
        src = await createImageBitmap(id);
      } else continue;
    } catch (e) { continue; }
    const s = Math.min(1, maxDim / Math.max(src.width, src.height)), c = mk(src.width * s, src.height * s), x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height); src.close && src.close();
    const nb = new Uint8Array(await (await blobOf(c, 'image/jpeg', q)).arrayBuffer());
    if (fname === '/DCTDecode' && nb.length >= data.length) continue;
    const dict = { Type: 'XObject', Subtype: 'Image', Width: c.width, Height: c.height, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' };
    const sm = d.get(NM('SMask')); if (sm) dict.SMask = sm;
    ctx.assign(ref, ctx.stream(nb, { Type: NM('XObject'), Subtype: NM('Image'), Width: c.width, Height: c.height, ColorSpace: NM('DeviceRGB'), BitsPerComponent: 8, Filter: NM('DCTDecode'), ...(sm ? { SMask: sm } : {}) }));
    changed++;
  }
  return { bytes: await doc.save({ useObjectStreams: true }), changed };
}
/** Shrink a PDF to `kb`. Tries to keep real text first; falls back to images with an invisible text layer. */
async function smartCompress(file, kb, prog = () => { }) {
  const target = kb * 1024;
  if (file.size <= target) return { blob: file.slice(0, file.size, 'application/pdf'), note: 'Already smaller than the target, left unchanged.' };
  const orig = await bytesOf(file); let best = null;
  try {
    const levels = [[2600, .85], [2200, .78], [1900, .72], [1700, .66], [1500, .6], [1300, .55], [1150, .5], [1000, .46], [900, .42], [800, .38], [700, .34], [600, .3], [520, .27], [450, .24], [380, .2]];
    for (let i = 0; i < levels.length; i++) {
      prog(i / levels.length * .4); await tick();
      const r = await shrinkImages(orig, levels[i][0], levels[i][1]);
      if (!r.changed && i === 0) break; // nothing to recompress
      const b = pdfBlob(r.bytes); if (!best || b.size < best.size) best = b;
      if (b.size <= target) return { blob: b, note: 'Text kept as real, selectable text.' };
    }
  } catch (e) { console.warn('image recompress failed', e); }
  // rasterise with an invisible text layer
  const doc = await openJs(file), n = doc.numPages, MAXS = 2.4, full = [];
  for (let i = 1; i <= n; i++) { full.push(await renderWithText(doc, i, MAXS)); prog(.4 + i / n * .3); await tick(); }
  const cache = new Map(), at = s => { const k = s.toFixed(3); if (!cache.has(k)) cache.set(k, full.map(it => ({ ...it, c: s >= .999 ? it.c : resample(it.c, it.c.width * s, it.c.height * s) }))); return cache.get(k); };
  // sharp first (about 170 dpi), shrink only as far as needed to keep a good JPEG quality
  const fit = await Lib.fitEncode(async (sc, q) => { await tick(); return buildRasterPdf(at(sc), q); }, target, { smax: 1, smin: .12, qGood: .74, qHi: .93 });
  prog(.95);
  if (fit.fit) return { blob: fit.blob, note: 'Pages were re-drawn as images to reach this size; an invisible text layer keeps the text searchable.' };
  let last = fit.blob;
  if (best && best.size < last.size) last = best;
  if (file.size < last.size) return { blob: file.slice(0, file.size, 'application/pdf'), note: `Could not reach ${kb} KB without making the file bigger; the original (${Lib.fmtSize(file.size)}) is already the smallest.` };
  return { blob: last, note: `Could not reach ${kb} KB; this is the smallest result (${Lib.fmtSize(last.size)}).` };
}
const compressTool = (f, kb, prog) => smartCompress(f, kb, prog).then(r => ({ ...outPdf(f, '_' + (kb >= 1024 ? kb / 1024 + 'MB' : kb + 'KB'), r.blob), note: r.note }));

/* ---------- extract images inside a PDF ---------- */
async function extractImages(file, o, prog) {
  const js = await openJs(file), idx = parseRanges(o.pages, js.numPages), res = [], seen = new Set(), OPS = pdfjsLib.OPS; let k = 0;
  for (const pi of idx) {
    const pg = await js.getPage(pi + 1), ol = await pg.getOperatorList();
    for (let i = 0; i < ol.fnArray.length; i++) {
      if (ol.fnArray[i] !== OPS.paintImageXObject && ol.fnArray[i] !== OPS.paintInlineImageXObject) continue;
      const name = ol.argsArray[i][0]; let img;
      if (ol.fnArray[i] === OPS.paintInlineImageXObject) img = ol.argsArray[i][0];
      else { if (seen.has(name)) continue; seen.add(name); img = await new Promise(r => { try { (name.startsWith('g_') ? pg.commonObjs : pg.objs).get(name, r); } catch (e) { r(null); } }); }
      if (!img || !img.width || img.width * img.height < (+o.min) ** 2) continue;
      const c = mk(img.width, img.height), x = c.getContext('2d');
      if (img.bitmap) x.drawImage(img.bitmap, 0, 0);
      else if (img.data) {
        const id = x.createImageData(img.width, img.height), p = id.data, d = img.data, n = img.width * img.height;
        if (d.length === n * 4) p.set(d); else if (d.length === n * 3) for (let a = 0, b = 0; a < n; a++) { p[a * 4] = d[b++]; p[a * 4 + 1] = d[b++]; p[a * 4 + 2] = d[b++]; p[a * 4 + 3] = 255; }
        else if (d.length === n) for (let a = 0; a < n; a++) { p[a * 4] = p[a * 4 + 1] = p[a * 4 + 2] = d[a]; p[a * 4 + 3] = 255; }
        else { const stride = Math.ceil(img.width / 8); for (let yy = 0; yy < img.height; yy++) for (let xx = 0; xx < img.width; xx++) { const v = (d[yy * stride + (xx >> 3)] >> (7 - (xx & 7)) & 1) ? 255 : 0, a = yy * img.width + xx; p[a * 4] = p[a * 4 + 1] = p[a * 4 + 2] = v; p[a * 4 + 3] = 255; } }
        x.putImageData(id, 0, 0);
      } else continue;
      const png = o.fmt === 'png', blob = await blobOf(png ? c : flatten(c), png ? 'image/png' : 'image/jpeg', .92);
      res.push({ blob, name: `${baseName(file)}_img${String(++k).padStart(3, '0')}.${png ? 'png' : 'jpg'}`, w: c.width, h: c.height });
    }
    prog((idx.indexOf(pi) + 1) / idx.length); await tick();
  }
  if (!res.length) res.push({ text: `${file.name}: no embedded pictures found (the pages may be vector graphics or text only). Use "pages as images" instead.` });
  return res;
}

/* ---------- shipping label detection ---------- */
function inkProfile(c) {
  const w = 360, s = w / c.width, cv = mk(w, c.height * s), x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(c, 0, 0, cv.width, cv.height);
  const { data, width, height } = x.getImageData(0, 0, cv.width, cv.height), ink = new Uint8Array(width * height);
  for (let i = 0; i < ink.length; i++) ink[i] = (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3 < 200 ? 1 : 0;
  return { ink, width, height };
}
/** Find the label area (fractions of the page) in a rendered page. */
function detectLabel(c, o = {}) {
  const { ink, width: W, height: H } = inkProfile(c), rowInk = new Float32Array(H), rowAny = new Uint8Array(H);
  for (let y = 0; y < H; y++) { let n = 0; for (let x = 0; x < W; x++) n += ink[y * W + x]; rowInk[y] = n / W; rowAny[y] = n > 0 ? 1 : 0; }
  let first = rowAny.indexOf(1); if (first < 0) return null;
  let last = H - 1; while (last > 0 && !rowAny[last]) last--;
  // 1) a horizontal rule (solid or dashed) between 25% and 75% of the content separates label from invoice
  let cut = -1;
  for (let y = Math.round(first + (last - first) * .25); y < first + (last - first) * .8; y++) if (rowInk[y] >= .45 && rowInk[Math.min(H - 1, y + 3)] < .45) { cut = y; break; }
  // 2) otherwise the widest blank gap in the middle of the content
  if (cut < 0) {
    let bestGap = 0, gs = -1;
    for (let y = Math.round(first + (last - first) * .25); y <= first + (last - first) * .8; y++) { if (!rowAny[y]) { if (gs < 0) gs = y; if (y - gs + 1 > bestGap) { bestGap = y - gs + 1; cut = gs + bestGap / 2; } } else gs = -1; }
    if (bestGap < H * .025) cut = last + 1; // no clear split: the whole content is the label
  }
  cut = Math.round(cut);
  let y0 = first, y1 = Math.min(last, cut - 1), x0 = W, x1 = 0;
  while (y1 > y0 && !rowAny[y1]) y1--;
  for (let y = y0; y <= y1; y++) for (let x = 0; x < W; x++) if (ink[y * W + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
  const m = 4; x0 = Math.max(0, x0 - m); x1 = Math.min(W - 1, x1 + m); y0 = Math.max(0, y0 - m); y1 = Math.min(H - 1, y1 + m);
  return { l: x0 / W, t: y0 / H, w: (x1 - x0 + 1) / W, h: (y1 - y0 + 1) / H };
}

/* ---------- split by size ---------- */
async function splitBySize(file, kb) {
  const src = await loadDoc(file), n = src.getPageCount(), limit = kb * 1024, groups = []; let cur = [];
  const sizeOf = async idx => (await extractPages(src, idx)).size;
  for (let i = 0; i < n; i++) {
    const t = [...cur, i];
    if (cur.length && await sizeOf(t) > limit) { groups.push(cur); cur = [i]; } else cur = t;
  }
  if (cur.length) groups.push(cur);
  return { src, groups };
}
