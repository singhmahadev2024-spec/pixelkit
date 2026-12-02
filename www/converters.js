'use strict';
/* Office / EPUB / OCR converters, protect + seal tools. Needs pdftools.js helpers, JSZip, mammoth, SheetJS, Tesseract. */
const WIN = /^[\x09\x0A\x0D\x20-\x7E\xA0-\xFF‘’‚“”„–—•…€™‰†‡]*$/;
const pick = (files, re, what) => { const r = files.filter(f => re.test(f.name)); if (!r.length) throw new Error('Add ' + what); return r; };
async function eachIn(list, prog, fn) {
  const out = [];
  for (let i = 0; i < list.length; i++) {
    prog(i / list.length); await tick();
    try { out.push(...[].concat(await fn(list[i], i))); } catch (e) { console.error(e); out.push({ text: list[i].name + ': failed (' + (e.message || e) + ')' }); }
  }
  return out;
}
const loadImg = src => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; });
const esc = s => s.replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s); };

/* ---------- block layout -> PDF (selectable text when the text is Latin, system-font image pages otherwise) ---------- */
async function pdfPainter(W, H) {
  const doc = await PL.PDFDocument.create();
  const F = { n: await doc.embedFont(PL.StandardFonts.Helvetica), b: await doc.embedFont(PL.StandardFonts.HelveticaBold), m: await doc.embedFont(PL.StandardFonts.Courier) };
  const f = (b, m) => m ? F.m : b ? F.b : F.n; let pg;
  return {
    measure: (s, z, b, m) => f(b, m).widthOfTextAtSize(s, z), newPage() { pg = doc.addPage([W, H]); },
    text(x, y, s, z, b, m) { if (s.trim()) pg.drawText(s, { x, y: H - y, size: z, font: f(b, m) }); },
    rect(x, y, w, h) { pg.drawRectangle({ x, y: H - y - h, width: w, height: h, borderColor: PL.rgb(.6, .6, .6), borderWidth: .5 }); },
    async img(el, x, y, w, h) { const c = mk(el.naturalWidth, el.naturalHeight); c.getContext('2d').drawImage(el, 0, 0); pg.drawImage(await embedCanvas(doc, c, .9), { x, y: H - y - h, width: w, height: h }); },
    async finish() { return pdfBlob(await doc.save()); }
  };
}
function canvasPainter(W, H) {
  const k = 2, items = [], mx = mk(10, 10).getContext('2d'); let c, x;
  const fs = (z, b, m) => `${b ? '700 ' : ''}${z * k}px ${m ? 'ui-monospace,Menlo,Consolas,monospace' : 'system-ui,"Segoe UI","Noto Sans","Noto Sans Devanagari",sans-serif'}`;
  return {
    measure: (s, z, b, m) => { mx.font = fs(z, b, m); return mx.measureText(s).width / k; },
    newPage() { c = mk(W * k, H * k); x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#000'; items.push({ c, w: W, h: H }); },
    text(px, y, s, z, b, m) { x.font = fs(z, b, m); x.fillText(s, px * k, y * k); },
    rect(px, y, w, h) { x.strokeStyle = '#999'; x.lineWidth = k * .5; x.strokeRect(px * k, y * k, w * k, h * k); },
    async img(el, px, y, w, h) { x.drawImage(el, px * k, y * k, w * k, h * k); },
    async finish() { return pdfFromCanvases(items, .88); }
  };
}
async function blocksToPdf(blocks, o = {}) {
  let [W, H] = PAGE_SIZES[o.size || 'a4']; if (o.landscape) [W, H] = [H, W];
  const M = (o.mm ?? 20) * MM, base = +o.fs || 11, avail = W - 2 * M;
  for (const b of blocks) if (b.t === 'img' && b.src && !b.el) b.el = await loadImg(b.src);
  const latin = blocks.every(b => (b.t === 'table' ? b.rows.flat() : [b.text || '']).every(s => WIN.test(s)));
  const P = latin ? await pdfPainter(W, H) : canvasPainter(W, H);
  let y = M; const page = () => { P.newPage(); y = M; }; page();
  const ensure = h => { if (y + h > H - M) page(); };
  const wrap = (text, maxW, z, b, m) => {
    const lines = [];
    for (const para of String(text).split('\n')) {
      let cur = '';
      for (const word of para.split(' ')) { const t = cur ? cur + ' ' + word : word; if (!cur || P.measure(t, z, b, m) <= maxW) cur = t; else { lines.push(cur); cur = word; } }
      while (cur.length > 1 && P.measure(cur, z, b, m) > maxW) { let cut = cur.length - 1; while (cut > 1 && P.measure(cur.slice(0, cut), z, b, m) > maxW) cut--; lines.push(cur.slice(0, cut)); cur = cur.slice(cut); }
      lines.push(cur);
    }
    return lines;
  };
  const textBlock = (text, z, bold, mono, indent, gapBefore, gapAfter) => {
    if (y > M) y += gapBefore;
    for (const ln of wrap(text, avail - indent, z, bold, mono)) { ensure(z * 1.35); P.text(M + indent, y + z, ln, z, bold, mono); y += z * 1.35; }
    y += gapAfter;
  };
  for (const b of blocks) {
    if (b.t === 'h') { const z = base * [0, 1.9, 1.6, 1.35, 1.2, 1.1, 1.05][b.lvl || 1]; ensure(z * 2.5); textBlock(b.text, z, true, false, 0, z * .5, z * .25); } else if (b.t === 'p') textBlock(b.text, base, false, false, 0, 0, base * .5);
    else if (b.t === 'li') textBlock(b.text, base, false, false, 16 + (b.depth || 0) * 14, 0, base * .25);
    else if (b.t === 'pre') textBlock(b.text, base * .85, false, true, 0, base * .3, base * .5);
    else if (b.t === 'hr') { ensure(base); P.rect(M, y + base / 2, avail, 0); y += base; } else if (b.t === 'pagebreak') { if (y > M) page(); } else if (b.t === 'img' && b.el) {
      let w = Math.min(avail, b.el.naturalWidth * .75), h = w * b.el.naturalHeight / b.el.naturalWidth; const mh = H - 2 * M; if (h > mh) { w *= mh / h; h = mh; }
      ensure(h); await P.img(b.el, M, y, w, h); y += h + base * .5;
    } else if (b.t === 'table') {
      const z = Math.max(5, Math.min(base * .85, +o.tfs || 99)), cols = Math.max(...b.rows.map(r => r.length)), pad = 3;
      const rows = b.rows.map(r => Array.from({ length: cols }, (_, i) => r[i] ?? ''));
      let nat = Array(cols).fill(24);
      rows.forEach((r, ri) => r.forEach((c, i) => { nat[i] = Math.max(nat[i], Math.min(P.measure(c, z, b.header && ri === 0), avail * .6) + 2 * pad); }));
      const tot = nat.reduce((a, c) => a + c, 0), widths = tot <= avail ? nat : nat.map(w => w * avail / tot);
      if (y > M) y += base * .3;
      rows.forEach((r, ri) => {
        const cells = r.map((c, i) => wrap(c, Math.max(8, widths[i] - 2 * pad), z, b.header && ri === 0)), rh = Math.max(1, ...cells.map(c => c.length)) * z * 1.25 + 2 * pad;
        ensure(rh); let cx = M;
        cells.forEach((cl, i) => { P.rect(cx, y, widths[i], rh); cl.forEach((ln, j) => P.text(cx + pad, y + pad + z + j * z * 1.25, ln, z, b.header && ri === 0)); cx += widths[i]; });
        y += rh;
      });
      y += base * .6;
    }
  }
  return P.finish();
}
/** Convert parsed HTML into layout blocks. */
function htmlToBlocks(root) {
  const out = [], txt = n => (n.textContent || '').replace(/\s+/g, ' ').trim();
  const imgs = n => [...n.querySelectorAll('img')].forEach(i => { const s = i.getAttribute('src'); if (s) out.push({ t: 'img', src: s }); });
  const walk = (n, depth = 0) => {
    for (const c of n.children) {
      const tag = c.tagName.toLowerCase();
      if (/^h[1-6]$/.test(tag)) { const t = txt(c); if (t) out.push({ t: 'h', lvl: +tag[1], text: t }); imgs(c); } else if (tag === 'ul' || tag === 'ol') {
        [...c.children].filter(l => l.tagName.toLowerCase() === 'li').forEach((li, i) => { const nested = li.querySelector('ul,ol'); const t = nested ? [...li.childNodes].filter(x => x !== nested).map(x => x.textContent).join(' ').replace(/\s+/g, ' ').trim() : txt(li); if (t) out.push({ t: 'li', depth, text: (tag === 'ol' ? (i + 1) + '. ' : '• ') + t }); if (nested) walk(li, depth + 1); });
      } else if (tag === 'table') {
        const rows = [...c.querySelectorAll('tr')].map(tr => [...tr.children].map(txt)).filter(r => r.some(Boolean));
        if (rows.length) out.push({ t: 'table', rows, header: !!c.querySelector('th') });
      } else if (tag === 'pre') out.push({ t: 'pre', text: c.textContent.replace(/\t/g, '    ').replace(/\n$/, '') });
      else if (tag === 'hr') out.push({ t: 'hr' });
      else if (tag === 'img') { const s = c.getAttribute('src'); if (s) out.push({ t: 'img', src: s }); } else if (tag === 'p' || tag === 'blockquote' || tag === 'figcaption' || (tag === 'div' && !c.querySelector('p,div,table,ul,ol,h1,h2,h3,h4,h5,h6,pre,blockquote'))) {
        const t = txt(c); if (t) out.push({ t: 'p', text: t }); imgs(c);
      } else if (tag === 'script' || tag === 'style') continue; else walk(c, depth);
    }
  };
  walk(root);
  return out;
}

/* ---------- EPUB ---------- */
const MIMES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
function zipResolve(base, t) { t = decodeURIComponent(t.split('#')[0]); const parts = (base.slice(0, base.lastIndexOf('/') + 1) + t).split('/'), out = []; for (const s of parts) { if (s === '..') out.pop(); else if (s !== '.' && s !== '') out.push(s); } return out.join('/'); }
async function epubToBlocks(file) {
  const zip = await JSZip.loadAsync(file), parse = (s, t) => new DOMParser().parseFromString(s, t);
  const cont = parse(await zip.file('META-INF/container.xml').async('string'), 'application/xml');
  const opfPath = cont.getElementsByTagName('rootfile')[0].getAttribute('full-path'), opf = parse(await zip.file(opfPath).async('string'), 'application/xml');
  const man = {}; [...opf.getElementsByTagName('item')].forEach(i => man[i.getAttribute('id')] = i.getAttribute('href'));
  const title = opf.getElementsByTagName('dc:title')[0]?.textContent?.trim(), blocks = [];
  if (title) blocks.push({ t: 'h', lvl: 1, text: title });
  for (const ref of [...opf.getElementsByTagName('itemref')]) {
    const href = man[ref.getAttribute('idref')]; if (!href) continue;
    const path = zipResolve(opfPath, href), f = zip.file(path); if (!f || !/\.(x?html?)$/i.test(path)) continue;
    const doc = parse(await f.async('string'), 'text/html');
    for (const im of doc.querySelectorAll('img')) {
      const p = zipResolve(path, im.getAttribute('src') || ''), zf = zip.file(p);
      if (zf) im.setAttribute('src', `data:${MIMES[p.split('.').pop().toLowerCase()] || 'image/png'};base64,` + await zf.async('base64')); else im.removeAttribute('src');
    }
    const b = htmlToBlocks(doc.body); if (b.length) { if (blocks.length > 1) blocks.push({ t: 'pagebreak' }); blocks.push(...b); }
  }
  return blocks;
}

/* ---------- PPTX parsing + canvas rendering (also used by the viewer) ---------- */
const isTitle = t => t === 'title' || t === 'ctrTitle';
async function parsePptx(file) {
  const zip = await JSZip.loadAsync(file), dp = new DOMParser();
  const xml = async p => { const f = zip.file(p); return f ? dp.parseFromString(await f.async('string'), 'application/xml') : null; };
  const dirOf = p => p.slice(0, p.lastIndexOf('/') + 1);
  const relsOf = async p => { const d = await xml(dirOf(p) + '_rels/' + p.split('/').pop() + '.rels'), m = {}; if (d) [...d.getElementsByTagName('Relationship')].forEach(r => m[r.getAttribute('Id')] = zipResolve(p, r.getAttribute('Target'))); return m; };
  const pres = await xml('ppt/presentation.xml'); if (!pres) throw new Error('Not a valid .pptx file');
  const sz = pres.getElementsByTagName('p:sldSz')[0], W = +sz.getAttribute('cx'), H = +sz.getAttribute('cy'), prels = await relsOf('ppt/presentation.xml');
  const slidePaths = [...pres.getElementsByTagName('p:sldId')].map(e => prels[e.getAttribute('r:id')]).filter(Boolean);
  const theme = {}, tp = Object.values(prels).find(p => /theme\/theme\d*\.xml$/.test(p));
  if (tp) { const t = await xml(tp), cs = t.getElementsByTagName('a:clrScheme')[0]; if (cs) [...cs.children].forEach(c => { const v = c.firstElementChild; if (v) theme[c.localName] = v.localName === 'srgbClr' ? v.getAttribute('val') : v.getAttribute('lastClr'); }); }
  const alias = { tx1: 'dk1', bg1: 'lt1', tx2: 'dk2', bg2: 'lt2' };
  const clr = el => { const c = el && (el.getElementsByTagName('a:srgbClr')[0] || el.getElementsByTagName('a:schemeClr')[0]); if (!c) return null; if (c.localName === 'srgbClr') return '#' + c.getAttribute('val'); const hx = theme[alias[c.getAttribute('val')] || c.getAttribute('val')]; return hx ? '#' + hx : null; };
  const xf = sp => { const x = sp.getElementsByTagName('a:xfrm')[0]; if (!x) return null; const o = x.getElementsByTagName('a:off')[0], e = x.getElementsByTagName('a:ext')[0]; return o && e ? { x: +o.getAttribute('x'), y: +o.getAttribute('y'), w: +e.getAttribute('cx'), h: +e.getAttribute('cy') } : null; };
  const phs = async path => { const d = path && await xml(path), out = []; if (d) [...d.getElementsByTagName('p:sp')].forEach(sp => { const ph = sp.getElementsByTagName('p:ph')[0]; if (ph) out.push({ type: ph.getAttribute('type') || 'body', idx: ph.getAttribute('idx'), xf: xf(sp) }); }); return out; };
  const bgOf = async path => { const d = path && await xml(path), bg = d?.getElementsByTagName('p:bg')[0]; return bg ? clr(bg.getElementsByTagName('a:solidFill')[0]) : null; };
  const slides = [];
  for (const sp of slidePaths) {
    const d = await xml(sp), rels = await relsOf(sp), layout = Object.values(rels).find(p => /slideLayouts\//.test(p)), lrels = layout ? await relsOf(layout) : {}, master = Object.values(lrels).find(p => /slideMasters\//.test(p));
    const lph = await phs(layout), mph = await phs(master), bg = (await bgOf(sp)) || (await bgOf(layout)) || (await bgOf(master)) || '#ffffff', shapes = [];
    const place = ph => { const hit = (ph.getAttribute('idx') && lph.find(p => p.idx === ph.getAttribute('idx') && p.xf)) || lph.find(p => p.type === (ph.getAttribute('type') || 'body') && p.xf) || mph.find(p => p.type === (isTitle(ph.getAttribute('type')) ? 'title' : 'body') && p.xf); return hit && hit.xf; };
    for (const el of [...d.getElementsByTagName('*')].filter(e => e.nodeName === 'p:sp' || e.nodeName === 'p:pic')) {
      const ph = el.getElementsByTagName('p:ph')[0], box = xf(el) || (ph && place(ph));
      if (el.nodeName === 'p:pic') {
        const blip = el.getElementsByTagName('a:blip')[0], path = blip && rels[blip.getAttribute('r:embed')], f = path && zip.file(path);
        if (box && f) { try { shapes.push({ k: 'pic', box, img: await createImageBitmap(new Blob([await f.async('uint8array')])) }); } catch (e) { /* unsupported image type (e.g. EMF) */ } }
        continue;
      }
      if (!box) continue;
      const spPr = [...el.children].find(c => c.nodeName === 'p:spPr'), fill = spPr && [...spPr.children].find(c => c.nodeName === 'a:solidFill');
      if (fill) shapes.push({ k: 'rect', box, fill: clr(fill) });
      const type = ph ? ph.getAttribute('type') || 'body' : null, dflt = isTitle(type) ? 40 : type === 'subTitle' ? 24 : type === 'body' ? 20 : 18, paras = [];
      for (const p of el.getElementsByTagName('a:p')) {
        const runs = []; let sz0 = null;
        for (const r of [...p.children]) {
          if (r.nodeName === 'a:br') { runs.push({ t: '\n' }); continue; }
          if (r.nodeName !== 'a:r' && r.nodeName !== 'a:fld') continue;
          const rp = r.getElementsByTagName('a:rPr')[0], t = r.getElementsByTagName('a:t')[0]?.textContent || ''; if (rp && rp.getAttribute('sz') && !sz0) sz0 = +rp.getAttribute('sz') / 100;
          runs.push({ t, sz: rp && rp.getAttribute('sz') ? +rp.getAttribute('sz') / 100 : null, b: rp?.getAttribute('b') === '1' || (isTitle(type) && !rp), i: rp?.getAttribute('i') === '1', color: rp && clr(rp.getElementsByTagName('a:solidFill')[0]) });
        }
        const pPr = p.getElementsByTagName('a:pPr')[0], end = p.getElementsByTagName('a:endParaRPr')[0];
        paras.push({ runs, sz: sz0 || (end?.getAttribute('sz') ? +end.getAttribute('sz') / 100 : dflt), algn: pPr?.getAttribute('algn') || (type === 'ctrTitle' || type === 'subTitle' ? 'ctr' : 'l'), bullet: !!pPr?.getElementsByTagName('a:buChar')[0] || (type === 'body' && !pPr?.getElementsByTagName('a:buNone')[0] && runs.some(r => r.t)) });
      }
      if (paras.some(p => p.runs.some(r => r.t.trim()))) shapes.push({ k: 'text', box, paras, center: /ctrTitle|subTitle/.test(type || ''), tx: theme.dk1 ? '#' + theme.dk1 : '#000000' });
    }
    slides.push({ bg, shapes });
  }
  return { W, H, slides };
}
function renderSlide(deck, slide, widthPx) {
  const s = widthPx / deck.W, c = mk(widthPx, deck.H * s), x = c.getContext('2d'), pt = s * 12700;
  x.fillStyle = slide.bg; x.fillRect(0, 0, c.width, c.height);
  for (const sh of slide.shapes) {
    const b = sh.box, bx = b.x * s, by = b.y * s, bw = b.w * s, bh = b.h * s;
    if (sh.k === 'rect') { x.fillStyle = sh.fill || '#ccc'; x.fillRect(bx, by, bw, bh); } else if (sh.k === 'pic') x.drawImage(sh.img, bx, by, bw, bh);
    else {
      const inset = 7.2 * pt, maxW = bw - 2 * inset, lines = [];
      for (const p of sh.paras) {
        const z = p.sz * pt, runs = p.runs.map(r => ({ ...r, z: (r.sz || p.sz) * pt }));
        let words = []; if (p.bullet) words.push({ w: '• ', r: runs[0] || { z, color: null } });
        runs.forEach(r => (r.t === '\n' ? [r.t] : r.t.split(/(\s+)/)).forEach(w => { if (w) words.push({ w, r }); }));
        let cur = [], cw = 0; const flush = () => { lines.push({ parts: cur, w: cw, z, algn: p.algn }); cur = []; cw = 0; };
        for (const wd of words) {
          x.font = `${wd.r.i ? 'italic ' : ''}${wd.r.b ? '700 ' : ''}${wd.r.z || z}px system-ui,"Segoe UI","Noto Sans",sans-serif`;
          if (wd.w === '\n') { flush(); continue; }
          const w = x.measureText(wd.w).width; if (cw + w > maxW && cur.length && wd.w.trim()) flush();
          if (!cur.length && !wd.w.trim()) continue; cur.push({ ...wd, mw: w }); cw += w;
        }
        flush();
      }
      const total = lines.reduce((a, l) => a + l.z * 1.2, 0); let y = sh.center ? by + (bh - total) / 2 : by + inset * .5;
      for (const l of lines) {
        let px = bx + inset + (l.algn === 'ctr' ? (maxW - l.w) / 2 : l.algn === 'r' ? maxW - l.w : 0); y += l.z * 1.2;
        for (const pr of l.parts) { x.font = `${pr.r.i ? 'italic ' : ''}${pr.r.b ? '700 ' : ''}${pr.r.z || l.z}px system-ui,"Segoe UI","Noto Sans",sans-serif`; x.fillStyle = pr.r.color || sh.tx; x.fillText(pr.w, px, y - l.z * .2); px += pr.mw; }
      }
    }
  }
  return c;
}

/* ---------- PDF text extraction (lines, paragraphs, cells) ---------- */
async function pageLines(js, n) {
  const tc = await (await js.getPage(n)).getTextContent();
  const items = tc.items.filter(i => i.str && i.str.trim()).map(i => ({ x: i.transform[4], y: i.transform[5], sz: Math.abs(i.transform[3]) || i.height || 10, w: i.width, s: i.str, bold: /bold|black|heavy/i.test(i.fontName + (tc.styles[i.fontName]?.fontFamily || '')) }));
  items.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const it of items) { const L = lines[lines.length - 1]; if (L && Math.abs(L.y - it.y) < Math.max(2, L.sz * .4)) L.items.push(it); else lines.push({ y: it.y, sz: it.sz, items: [it] }); }
  lines.forEach(L => { L.items.sort((a, b) => a.x - b.x); L.sz = Math.max(...L.items.map(i => i.sz)); L.bold = L.items.every(i => i.bold); });
  return lines;
}
const lineText = L => { let t = ''; L.items.forEach((it, i) => { if (i) { const p = L.items[i - 1]; if (it.x - (p.x + p.w) > L.sz * .15 && !t.endsWith(' ') && !it.s.startsWith(' ')) t += ' '; } t += it.s; }); return t.trim(); };
const lineCells = L => { const cells = []; let cur = ''; L.items.forEach((it, i) => { const p = L.items[i - 1]; if (p && it.x - (p.x + p.w) > L.sz * .9) { cells.push(cur.trim()); cur = ''; } cur += (cur && p && it.x - (p.x + p.w) > L.sz * .15 ? ' ' : '') + it.s; }); cells.push(cur.trim()); return cells; };
function toParagraphs(lines) {
  const sizes = lines.map(l => l.sz).sort((a, b) => a - b), med = sizes[Math.floor(sizes.length / 2)] || 10, out = []; let prev = null;
  for (const L of lines) {
    const t = lineText(L), head = L.sz > med * 1.25 && t.length < 120;
    if (prev && !head && !prev.heading && prev.y - L.y < prev.sz * 1.7 && Math.abs(L.sz - prev.sz) < 2) { out[out.length - 1].text += ' ' + t; } else out.push({ text: t, heading: head, size: L.sz, bold: L.bold || head });
    prev = { y: L.y, sz: L.sz, heading: head };
  }
  return out;
}

/* ---------- OCR ---------- */
let ocrW = null, ocrL = '';
async function ocrEngine(lang) {
  await loadLib('tesseract');
  if (ocrW && ocrL === lang) return ocrW;
  if (ocrW) { await ocrW.terminate(); ocrW = null; }
  const base = new URL('vendor/ocr/', document.baseURI).href;
  const local = lang.split('+').every(l => l === 'eng' || l === 'hin');
  ocrW = await Tesseract.createWorker(lang, 1, { workerPath: base + 'worker.min.js', corePath: base, langPath: local ? base : 'https://tessdata.projectnaptha.com/4.0.0_fast', gzip: true, workerBlobURL: false });
  ocrL = lang; return ocrW;
}
const flatWords = d => { const o = []; (d.blocks || []).forEach(b => b.paragraphs.forEach(p => p.lines.forEach(l => l.words.forEach(w => o.push(w))))); return o; };
async function ocrCanvas(c, lang) { const w = await ocrEngine(lang), { data } = await w.recognize(c, {}, { blocks: true }); return { text: data.text || '', words: data.words || flatWords(data) }; }
const EXTRA_LANGS = [['spa', 'Spanish'], ['fra', 'French'], ['deu', 'German'], ['ita', 'Italian'], ['por', 'Portuguese'], ['rus', 'Russian'], ['ara', 'Arabic'], ['ben', 'Bengali'], ['tam', 'Tamil'], ['tel', 'Telugu'], ['mar', 'Marathi'], ['guj', 'Gujarati'], ['kan', 'Kannada'], ['mal', 'Malayalam'], ['pan', 'Punjabi'], ['urd', 'Urdu'], ['chi_sim', 'Chinese (Simplified)'], ['jpn', 'Japanese'], ['kor', 'Korean'], ['tur', 'Turkish'], ['ind', 'Indonesian'], ['nld', 'Dutch']];
const langField = { k: 'lang', label: 'Language', type: 'select', def: 'eng', options: [['eng', 'English'], ['hin', 'Hindi'], ['eng+hin', 'English + Hindi'], ...EXTRA_LANGS.map(([c, n]) => [c, n + ' (one-time download)'])] };

/* ---------- file builders ---------- */
async function buildDocx(paras) {
  const zip = new JSZip(), body = paras.map(p => p.pageBreak ? '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' :
    `<w:p><w:pPr><w:spacing w:after="${p.heading ? 160 : 120}"/></w:pPr><w:r><w:rPr>${p.bold ? '<w:b/>' : ''}<w:sz w:val="${Math.round(Math.min(Math.max(p.size || 11, 8), 40) * 2)}"/></w:rPr><w:t xml:space="preserve">${esc(p.text)}</w:t></w:r></w:p>`).join('');
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}
async function buildEpub(title, chapters) {
  const zip = new JSZip(), id = 'urn:uuid:' + crypto.randomUUID();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file('META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  const page = (t, b) => `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>${esc(t)}</title><style>body{font-family:serif;line-height:1.5}</style></head><body>${b}</body></html>`;
  chapters.forEach((c, i) => zip.file(`OEBPS/ch${i + 1}.xhtml`, page(c.title, `<h2>${esc(c.title)}</h2>` + c.paras.map(p => p.heading ? `<h3>${esc(p.text)}</h3>` : `<p>${esc(p.text)}</p>`).join(''))));
  zip.file('OEBPS/nav.xhtml', page('Contents', `<nav epub:type="toc"><h1>Contents</h1><ol>${chapters.map((c, i) => `<li><a href="ch${i + 1}.xhtml">${esc(c.title)}</a></li>`).join('')}</ol></nav>`));
  zip.file('OEBPS/content.opf', `<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bid">${id}</dc:identifier><dc:title>${esc(title)}</dc:title><dc:language>en</dc:language><meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${chapters.map((_, i) => `<item id="c${i + 1}" href="ch${i + 1}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${chapters.map((_, i) => `<itemref idref="c${i + 1}"/>`).join('')}</spine></package>`);
  return zip.generateAsync({ type: 'blob', mimeType: 'application/epub+zip' });
}
/** Text paragraphs for a PDF page, using OCR when there is no text layer and `ocr` is set. */
async function pagePieces(js, n, o) {
  const lines = await pageLines(js, n);
  if (lines.length || !o.ocr) return { lines, paras: toParagraphs(lines) };
  const { c } = await renderPage(js, n, 200 / 72), r = await ocrCanvas(c, o.lang || 'eng');
  const paras = r.text.split(/\n\s*\n/).map(t => t.replace(/\s+/g, ' ').trim()).filter(Boolean).map(text => ({ text, size: 11 }));
  return { lines: [], paras, ocrLines: r.text.split('\n').filter(l => l.trim()) };
}

/* ---------- tools ---------- */
const officeFields = [{ k: 'size', label: 'Page size', type: 'select', def: 'a4', options: [['a4', 'A4'], ['letter', 'Letter'], ['a5', 'A5'], ['legal', 'Legal']] },
  { k: 'fs', label: 'Base font size (pt)', type: 'number', def: 11, min: 6, max: 30 }, { k: 'mm', label: 'Margin (mm)', type: 'number', def: 20, min: 5 }];
const CONV = [];
const addC = t => CONV.push({ section: 'pdf', ...t });

/* .odt / .rtf / legacy .doc: text-based readers */
async function odtBlocks(f) {
  const zip = await JSZip.loadAsync(f), x = await zip.file('content.xml').async('string'), d = new DOMParser().parseFromString(x, 'application/xml'), out = [];
  const body = d.getElementsByTagNameNS('*', 'text')[0], ln = e => e.localName;
  const walk = n => { for (const c of n.children) {
    const t = ln(c);
    if (t === 'h') out.push({ t: 'h', lvl: Math.min(4, +c.getAttribute('text:outline-level') || 1), text: c.textContent.trim() });
    else if (t === 'p') { const s = c.textContent.trim(); if (s) out.push({ t: 'p', text: s }); }
    else if (t === 'table') { const rows = [...c.getElementsByTagNameNS('*', 'table-row')].map(r => [...r.children].filter(k => ln(k) === 'table-cell').map(k => k.textContent.trim())); if (rows.length) out.push({ t: 'table', rows, header: true }); }
    else walk(c);
  } };
  if (body) walk(body); return out;
}
function rtfText(src) {
  let out = '', depth = 0, skip = -1, i = 0; const stack = [];
  const SKIP = /^(fonttbl|colortbl|stylesheet|info|pict|object|header|footer|\*)/;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '{') { stack.push(skip); depth++; i++; if (src[i] === '\\' && src[i + 1] === '*') { if (skip < 0) skip = depth; } } else if (ch === '}') { depth--; if (skip > depth) skip = stack.pop() ?? -1; else stack.pop(); i++; }
    else if (ch === '\\') {
      const m = /^\\([a-zA-Z]+)(-?\d+)? ?/.exec(src.slice(i, i + 40));
      if (m) { const w = m[1]; i += m[0].length;
        if (skip < 0 && SKIP.test(w) && w !== '*') { if (/^(fonttbl|colortbl|stylesheet|info|pict|object|header|footer)$/.test(w)) skip = depth; }
        else if (skip < 0) { if (w === 'par' || w === 'line' || w === 'row') out += '\n'; else if (w === 'tab' || w === 'cell') out += '\t'; else if (w === 'u') { let n = +m[2]; if (n < 0) n += 65536; out += String.fromCharCode(n); if (src[i] === '?') i++; } else if (w === 'emdash') out += '\u2014'; else if (w === 'endash') out += '\u2013'; else if (w === 'bullet') out += '\u2022'; }
      } else { const n = src[i + 1]; if (n === "'") { if (skip < 0) out += String.fromCharCode(parseInt(src.substr(i + 2, 2), 16)); i += 4; } else { if (skip < 0 && /[\\{}]/.test(n)) out += n; i += 2; } }
    } else { if (skip < 0 && ch !== '\r' && ch !== '\n') out += ch; i++; }
  }
  return out;
}
function docText(u8) { // legacy Word 97-2003: pull readable runs (text only)
  const runs = []; let cur = '';
  for (let i = 0; i < u8.length; i++) { const b = u8[i]; if ((b >= 32 && b < 127) || b === 13 || b === 9 || b >= 0xA0) cur += String.fromCharCode(b); else { if (cur.length >= 6) runs.push(cur); cur = ''; } }
  if (cur.length >= 6) runs.push(cur);
  const wide = []; cur = '';
  for (let i = 0; i + 1 < u8.length; i += 2) { const c = u8[i] | u8[i + 1] << 8; if ((c >= 32 && c < 0x2000) || c === 13 || c === 9) cur += String.fromCharCode(c); else { if (cur.length >= 6) wide.push(cur); cur = ''; } }
  if (cur.length >= 6) wide.push(cur);
  const a = runs.join('\n'), w = wide.join('\n'); return (w.length > a.length * .8 ? w : a).replace(/\r/g, '\n');
}
const textBlocks = t => t.split(/\n+/).map(s => s.trim()).filter(Boolean).map(s => ({ t: 'p', text: s }));
addC({
  id: 'p-word2pdf', group: 'Convert to PDF', name: 'Word to PDF', desc: 'Turn .docx, .odt, .rtf or .doc files into PDFs (headings, paragraphs, lists, tables and images; fonts and exact layout are simplified).',
  fields: [...officeFields, note('.docx keeps headings, lists, tables and images. .odt and .rtf keep text, headings and tables. Old .doc files come out as plain text only.')],
  async run(files, o, prog) {
    return eachIn(pick(files, /\.(docx|odt|rtf|doc)$/i, 'a Word, ODT or RTF file'), prog, async f => {
      let blocks;
      if (/\.docx$/i.test(f.name)) { const r = await mammoth.convertToHtml({ arrayBuffer: await f.arrayBuffer() }); blocks = htmlToBlocks(new DOMParser().parseFromString(r.value, 'text/html').body); }
      else if (/\.odt$/i.test(f.name)) blocks = await odtBlocks(f);
      else if (/\.rtf$/i.test(f.name)) blocks = textBlocks(rtfText(await f.text()));
      else { const u = new Uint8Array(await f.arrayBuffer()); if (u[0] === 0x50 && u[1] === 0x4B) { const r = await mammoth.convertToHtml({ arrayBuffer: u.buffer }); blocks = htmlToBlocks(new DOMParser().parseFromString(r.value, 'text/html').body); } else blocks = textBlocks(docText(u)); }
      if (!blocks.length) throw new Error('No content found');
      return outPdf(f, '', await blocksToPdf(blocks, o));
    });
  }
});
addC({
  id: 'p-xls2pdf', group: 'Convert to PDF', name: 'Excel to PDF', desc: 'Convert .xlsx, .xls or .csv to PDF with columns fitted to the page width.',
  fields: [{ k: 'orient', label: 'Orientation', type: 'select', def: 'auto', options: [['auto', 'Auto'], ['l', 'Landscape'], ['p', 'Portrait']] }, { k: 'size', label: 'Page size', type: 'select', def: 'a4', options: [['a4', 'A4'], ['letter', 'Letter'], ['a3', 'A3'], ['legal', 'Legal']] },
    { k: 'fs', label: 'Font size (pt)', type: 'number', def: 9, min: 5, max: 20 }, { k: 'mm', label: 'Margin (mm)', type: 'number', def: 10, min: 3 }],
  async run(files, o, prog) {
    return eachIn(pick(files, /\.(xlsx|xlsm|xls|csv)$/i, 'an Excel or CSV file'), prog, async f => {
      const wb = /\.csv$/i.test(f.name) ? XLSX.read(await f.text(), { type: 'string' }) : XLSX.read(await f.arrayBuffer(), { type: 'array' }), blocks = []; let maxCols = 0;
      wb.SheetNames.forEach((name, i) => {
        let rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, defval: '' }).map(r => r.map(c => String(c)));
        while (rows.length && !rows[rows.length - 1].some(Boolean)) rows.pop(); if (!rows.length) return;
        maxCols = Math.max(maxCols, ...rows.map(r => r.length)); if (i && blocks.length) blocks.push({ t: 'pagebreak' });
        if (wb.SheetNames.length > 1) blocks.push({ t: 'h', lvl: 3, text: name }); blocks.push({ t: 'table', rows, header: true });
      });
      if (!blocks.length) throw new Error('The workbook is empty');
      return outPdf(f, '', await blocksToPdf(blocks, { ...o, landscape: o.orient === 'l' || (o.orient === 'auto' && maxCols > 6), tfs: +o.fs }));
    });
  }
});
addC({
  id: 'p-ppt2pdf', group: 'Convert to PDF', name: 'PowerPoint to PDF', desc: 'Convert .pptx slides to PDF. Text, shapes and pictures are drawn; charts, SmartArt and tables are skipped.',
  fields: [{ k: 'px', label: 'Quality (slide width px)', type: 'select', def: '1600', options: [['1200', '1200 (smaller)'], ['1600', '1600'], ['2400', '2400 (sharper)']] }, { k: 'q', label: 'JPEG quality', type: 'range', min: 50, max: 100, def: 88 }],
  async run(files, o, prog) {
    return eachIn(pick(files, /\.pptx$/i, 'a .pptx file'), prog, async f => {
      const deck = await parsePptx(f); if (!deck.slides.length) throw new Error('No slides found');
      const items = deck.slides.map(s => ({ c: renderSlide(deck, s, +o.px), w: deck.W / 12700, h: deck.H / 12700 }));
      return outPdf(f, '', await pdfFromCanvases(items, o.q / 100));
    });
  }
});
addC({
  id: 'p-epub2pdf', group: 'Convert to PDF', name: 'EPUB to PDF', desc: 'Turn an EPUB ebook into a printable PDF.',
  fields: [...officeFields.slice(0, 1), { k: 'fs', label: 'Font size (pt)', type: 'number', def: 12, min: 6, max: 30 }, { k: 'mm', label: 'Margin (mm)', type: 'number', def: 18, min: 5 }],
  async run(files, o, prog) {
    return eachIn(pick(files, /\.epub$/i, 'an .epub file'), prog, async f => {
      const blocks = await epubToBlocks(f); if (!blocks.length) throw new Error('No readable content (DRM-protected books cannot be converted)');
      return outPdf(f, '', await blocksToPdf(blocks, o));
    });
  }
});

const ocrOpt = { k: 'ocr', label: 'Use OCR on scanned pages (slower)', type: 'checkbox', def: false };
addC({
  id: 'p-2word', group: 'Convert from PDF', name: 'PDF to Word', desc: 'Make an editable .docx from the text of a PDF. Headings and paragraphs are kept; images and exact layout are not.',
  fields: [ocrOpt, { ...langField, hide: o => !o.ocr }, pagesField()],
  async run(files, o, prog) {
    return each(files, prog, async f => {
      const js = await openJs(f), idx = parseRanges(o.pages, js.numPages), paras = [];
      for (let k = 0; k < idx.length; k++) { const pc = await pagePieces(js, idx[k] + 1, o); if (k) paras.push({ pageBreak: true }); paras.push(...pc.paras.map(p => ({ ...p, size: Math.min(p.size || 11, 24) }))); prog(k / idx.length); await tick(); }
      if (!paras.some(p => p.text)) throw new Error('No text found. Turn on OCR for scanned PDFs.');
      return { blob: await buildDocx(paras), name: baseName(f) + '.docx', before: f.size };
    });
  }
});
addC({
  id: 'p-2excel', group: 'Convert from PDF', name: 'PDF to Excel', desc: 'Turn tables in a PDF into rows and columns (works best on PDFs with a text layer).',
  fields: [{ k: 'sheets', label: 'Sheets', type: 'select', def: 'one', options: [['one', 'One sheet for all pages'], ['page', 'One sheet per page']] }, ocrOpt, { ...langField, hide: o => !o.ocr }, pagesField()],
  async run(files, o, prog) {
    return each(files, prog, async f => {
      const js = await openJs(f), idx = parseRanges(o.pages, js.numPages), wb = XLSX.utils.book_new(), all = [];
      const num = s => /^-?[\d,]+(\.\d+)?%?$/.test(s) && !/^0\d/.test(s) ? +s.replace(/[,%]/g, '') / (s.endsWith('%') ? 100 : 1) : s;
      for (let k = 0; k < idx.length; k++) {
        const pc = await pagePieces(js, idx[k] + 1, o), rows = pc.ocrLines ? pc.ocrLines.map(l => l.split(/\s{2,}|\t/).map(num)) : pc.lines.map(L => lineCells(L).map(num));
        if (o.sheets === 'page') { if (rows.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Page ' + (idx[k] + 1)); } else all.push(...rows);
        prog(k / idx.length); await tick();
      }
      if (o.sheets !== 'page') XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(all), 'Sheet1');
      if (!wb.SheetNames.length || (o.sheets !== 'page' && !all.length)) throw new Error('No text found. Turn on OCR for scanned PDFs.');
      return { blob: new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), name: baseName(f) + '.xlsx', before: f.size };
    });
  }
});
addC({
  id: 'p-2epub', group: 'Convert from PDF', name: 'PDF to EPUB', desc: 'Make an ebook for your reader from one or more PDFs (text only).',
  fields: [{ k: 'per', label: 'Pages per chapter', type: 'number', def: 10, min: 1 }, ocrOpt, { ...langField, hide: o => !o.ocr }],
  async run(files, o, prog) {
    return each(files, prog, async f => {
      const js = await openJs(f), chapters = [];
      for (let i = 1; i <= js.numPages; i += +o.per) {
        const paras = []; for (let n = i; n < Math.min(js.numPages + 1, i + +o.per); n++) { paras.push(...(await pagePieces(js, n, o)).paras); prog(n / js.numPages); await tick(); }
        if (paras.length) chapters.push({ title: `Pages ${i}-${Math.min(js.numPages, i + +o.per - 1)}`, paras });
      }
      if (!chapters.length) throw new Error('No text found. Turn on OCR for scanned PDFs.');
      return { blob: await buildEpub(baseName(f), chapters), name: baseName(f) + '.epub', before: f.size };
    });
  }
});
addC({
  id: 'p-ocr', group: 'Convert from PDF', name: 'OCR PDF (make searchable)', desc: 'Read scanned pages and add an invisible text layer so the PDF can be searched and copied. Also saves a .txt file.',
  fields: [langField, { k: 'dpi', label: 'Scan resolution', type: 'select', def: '200', options: [['150', '150 DPI (faster)'], ['200', '200 DPI'], ['300', '300 DPI (best)']] },
    { k: 'force', label: 'Re-OCR pages that already have text', type: 'checkbox', def: false }, pagesField(),
    note('Runs fully on your device; the first page takes a few seconds while the engine starts. Hindi pages are saved to the .txt file; the searchable PDF layer supports English/Latin text.')],
  async run(files, o, prog) {
    return each(files, prog, async f => {
      const js = await openJs(f), d = await loadDoc(f), font = await d.embedFont(PL.StandardFonts.Helvetica), pages = d.getPages(), idx = parseRanges(o.pages, js.numPages), s = +o.dpi / 72; let txt = '', words = 0;
      for (let k = 0; k < idx.length; k++) {
        const i = idx[k]; prog(k / idx.length); await tick();
        const has = (await pageLines(js, i + 1)).length > 0; if (has && !o.force) continue;
        const { c, w: pw, h: ph } = await renderPage(js, i + 1, s), r = await ocrCanvas(c, o.lang); txt += `--- Page ${i + 1} ---\n${r.text}\n\n`;
        const page = pages[i], { width, height } = page.getSize(), kx = width / c.width, ky = height / c.height;
        for (const wd of r.words) {
          const t = (wd.text || '').trim(); if (!t || !WIN.test(t)) continue;
          const bw = (wd.bbox.x1 - wd.bbox.x0) * kx, bh = (wd.bbox.y1 - wd.bbox.y0) * ky; let size = Math.max(4, bh * .85); const natural = font.widthOfTextAtSize(t, size); if (natural > bw && bw > 0) size = Math.max(3, size * bw / natural);
          try { page.drawText(t, { x: wd.bbox.x0 * kx, y: height - wd.bbox.y1 * ky + bh * .15, size, font, opacity: 0 }); words++; } catch (e) { /* unsupported glyph */ }
        }
      }
      if (!txt) return { text: f.name + ': every page already has text. Tick "Re-OCR pages that already have text" to run OCR anyway.' };
      return [outPdf(f, '_ocr', pdfBlob(await d.save())), { blob: new Blob([txt], { type: 'text/plain' }), name: baseName(f) + '_ocr.txt' }, { text: `${f.name}: ${words} words added to the searchable layer` }];
    });
  }
});

/* protect / seal / verify */
addC({
  id: 'p-protect', group: 'Protect', name: 'Password protect PDF', desc: 'Encrypt a PDF with AES-128 so a password is needed to open it, and limit printing, copying or editing.',
  fields: [{ k: 'user', label: 'Password to open', type: 'password', def: '' }, { k: 'owner', label: 'Owner password (optional, to change permissions)', type: 'password', def: '' },
    { k: 'print', label: 'Allow printing', type: 'checkbox', def: true }, { k: 'copy', label: 'Allow copying text', type: 'checkbox', def: true }, { k: 'edit', label: 'Allow editing and annotating', type: 'checkbox', def: false },
    note('Keep your password safe. There is no way to recover a lost password.')],
  async run(files, o, prog) {
    if (!o.user) throw new Error('Enter a password');
    return each(files, prog, async f => {
      const d = await loadDoc(f); await Crypt.encryptPdf(d, o);
      return outPdf(f, '_protected', pdfBlob(await d.save({ useObjectStreams: false })));
    });
  }
});
const SEAL = '%PIXELKIT-SEAL ';
const latin1Str = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return s; };
const sealDigest = (body, meta, pass) => { const m = Crypt.concat(body, new TextEncoder().encode(meta)); return Crypt.hex(pass ? Crypt.hmacSha256(new TextEncoder().encode(pass), m) : Crypt.sha256(m)); };
addC({
  id: 'p-seal', group: 'Protect', name: 'Seal PDF (tamper-evident)', desc: 'Stamp a hidden seal with signer, reason, time and a hash. Anyone with PixelKit can check later whether the file changed.',
  fields: [{ k: 'signer', label: 'Signer name', type: 'text', def: '' }, { k: 'reason', label: 'Reason (optional)', type: 'text', def: 'Approved' },
    { k: 'pass', label: 'Passphrase (optional; makes forgery impossible without it)', type: 'password', def: '' }, note('This is a tamper seal, not a certificate-based digital signature. It proves the file has not changed since sealing.')],
  async run(files, o, prog) {
    if (!o.signer.trim()) throw new Error('Enter the signer name');
    return each(files, prog, async f => {
      const body = new Uint8Array(await (await loadDoc(f)).save()), meta = JSON.stringify({ v: 1, signer: o.signer.trim(), reason: o.reason, time: new Date().toISOString(), keyed: !!o.pass });
      const seal = new TextEncoder().encode('\n' + SEAL + b64(new TextEncoder().encode(JSON.stringify({ meta, d: sealDigest(body, meta, o.pass) }))) + '\n');
      return outPdf(f, '_sealed', pdfBlob(Crypt.concat(body, seal)));
    });
  }
});
addC({
  id: 'p-verify', group: 'Protect', name: 'Verify sealed / signed PDF', desc: 'Check a PixelKit seal (signer, time, unchanged?) and detect certificate signatures inside any PDF.',
  fields: [{ k: 'pass', label: 'Passphrase (only if the seal used one)', type: 'password', def: '' }, note('Certificate-based signatures (Adobe, DSC and similar) are detected and counted, but their certificates are not validated here. Signatures from other tools such as Pi7 cannot be verified.')],
  async run(files, o, prog) {
    return each(files, prog, async f => {
      const u8 = new Uint8Array(await f.arrayBuffer()), s = latin1Str(u8), at = s.lastIndexOf('\n' + SEAL), sigs = (s.match(/\/ByteRange\s*\[/g) || []).length;
      let msg = f.name + '\n';
      if (at < 0) msg += 'No PixelKit seal found.'; else {
        try {
          const end = s.indexOf('\n', at + 1 + SEAL.length), j = JSON.parse(atob(s.slice(at + 1 + SEAL.length, end < 0 ? undefined : end).trim()).replace(/[\u0080-￿]/g, c => c)), m = JSON.parse(j.meta);
          const ok = sealDigest(u8.subarray(0, at), j.meta, o.pass) === j.d;
          msg += ok ? `VALID: unchanged since sealing\nSigner: ${m.signer}\nReason: ${m.reason || '-'}\nSealed: ${new Date(m.time).toLocaleString()}` : (m.keyed && !o.pass ? 'This seal needs its passphrase to verify. Enter it and run again.' : `NOT VALID: the file was changed after sealing${m.keyed ? ' (or the passphrase is wrong)' : ''}.\nSeal claims signer ${m.signer}, ${new Date(m.time).toLocaleString()}`);
        } catch (e) { msg += 'The seal is damaged or unreadable.'; }
      }
      msg += sigs ? `\nCertificate signatures present: ${sigs} (not validated here)` : '\nNo certificate signatures found.';
      return { text: msg };
    });
  }
});

/* image OCR (Image tools tab) */
CONV.push({
  section: 'img', id: 'i-ocr', group: 'Convert', name: 'Image to Text (OCR)', desc: 'Read text from photos and screenshots, entirely on your device.',
  fields: [langField], noOut: true,
  async run(files, o, prog) {
    return eachIn(files, prog, async f => {
      const r = await ocrCanvas(await loadCanvas(f), o.lang), text = r.text.trim();
      return [{ blob: new Blob([text], { type: 'text/plain' }), name: baseName(f) + '.txt', before: f.size }, { text: f.name + '\n' + (text || '(no text found)') }];
    });
  }
});

TOOLS.push(...CONV);
