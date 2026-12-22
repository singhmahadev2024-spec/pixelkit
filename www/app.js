'use strict';
/* Sutrapix: offline image toolkit. Everything runs locally in the browser engine. */
/* Heavy libraries load on demand (and quietly in the background once the page is idle); the service worker keeps them for offline use. */
const LIBS = { pdflib: 'vendor/pdf-lib.min.js', pdfjs: 'vendor/pdf.min.js', jszip: 'vendor/jszip.min.js', mammoth: 'vendor/mammoth.browser.min.js', xlsx: 'vendor/xlsx.full.min.js', tesseract: 'vendor/tesseract.min.js', qr: 'vendor/qrcode.js', gif: 'vendor/omggif.js', heic: 'vendor/heic2any.min.js' };
const _libP = {};
function loadLib(n) {
  return _libP[n] || (_libP[n] = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = LIBS[n];
    s.onload = () => { if (n === 'pdfjs') pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js'; res(); };
    s.onerror = () => { delete _libP[n]; rej(new Error('Could not load ' + n + '. Check your connection and try again.')); };
    document.head.append(s);
  }));
}
const loadLibs = (...n) => Promise.all(n.map(loadLib));
/* any tool that needs to fetch something shows what it is doing */
const libsFor = t => { const k = (t.id + ' ' + t.name).toLowerCase(), l = ['pdflib', 'pdfjs', 'jszip'];
  if (/excel|xls|csv/.test(k)) l.push('xlsx'); if (/word|docx|\bdoc\b/.test(k)) l.push('mammoth'); if (/ocr|text/.test(k)) l.push('tesseract'); return l; };
const idle = f => (window.requestIdleCallback || (g => setTimeout(g, 1800)))(f);
const $ = (s, r = document) => r.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag); for (const k in props) { if (k.includes('-')) e.setAttribute(k, props[k]); else e[k] = props[k]; }
  kids.flat().forEach(k => e.append(k));
  return e;
};

/* ---------- state ---------- */
const S = { section: 'img', bank: { img: [], pdf: [], more: [], suite: [], studio: [], bgs: [], bio: [] }, files: [], tool: null, o: {}, results: [], crop: { x: .1, y: .1, w: .8, h: .8 }, urls: [], busy: false };

/* ---------- canvas helpers ---------- */
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const isHeic = f => /heic|heif/i.test(f.type) || /\.(heic|heif)$/i.test(f.name);
const loadCanvas = async f => {
  let b;
  try { b = await createImageBitmap(f, { imageOrientation: 'from-image' }); }
  catch (e) {
    if (!isHeic(f)) throw e;
    PKBusy.start('Opening photo', 'Converting ' + f.name + ' (HEIC) so it can be edited…');
    try {
      await loadLib('heic');   // browsers that cannot open HEIC: decode it here
      const r = await heic2any({ blob: f, toType: 'image/jpeg', quality: .95 });
      b = await createImageBitmap(Array.isArray(r) ? r[0] : r);
    } finally { PKBusy.end(); }
  }
  const c = mk(b.width, b.height);
  c.getContext('2d').drawImage(b, 0, 0);
  b.close && b.close();
  return c;
};
const blobOf = (c, t = 'image/jpeg', q = .92) => new Promise(r => c.toBlob(r, t, q));
function flatten(c, bg = '#ffffff') {
  const o = mk(c.width, c.height), x = o.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, 0, 0);
  return o;
}
function resample(c, w, h) { // step-down for sharp results
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  let cur = c;
  while (cur.width / 2 > w && cur.height / 2 > h) {
    const n = mk(cur.width / 2, cur.height / 2);
    n.getContext('2d').drawImage(cur, 0, 0, n.width, n.height);
    cur = n;
  }
  const o = mk(w, h), x = o.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.drawImage(cur, 0, 0, w, h);
  return o;
}
/** Place c into a W x H canvas. mode: stretch | fit | fill | pad. zoom/px/py for fill. */
function sizeTo(c, W, H, mode, bg = '#ffffff', zoom = 1, px = 0, py = 0) {
  W = Math.max(1, Math.round(W)); H = Math.max(1, Math.round(H));
  if (mode === 'stretch') return resample(c, W, H);
  if (mode === 'fit') {
    const s = Math.min(W / c.width, H / c.height);
    return resample(c, c.width * s, c.height * s);
  }
  const out = mk(W, H), x = out.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  if (mode === 'pad') {
    const s = Math.min(W / c.width, H / c.height);
    const r = resample(c, c.width * s, c.height * s);
    x.drawImage(r, (W - r.width) / 2, (H - r.height) / 2);
    return out;
  }
  // fill (cover) with zoom and pan (px,py in -50..50 percent)
  const s = Math.max(W / c.width, H / c.height) * zoom;
  const sw = W / s, sh = H / s;
  const sx = Math.min(Math.max((c.width - sw) / 2 + (px / 100) * (c.width - sw), 0), Math.max(c.width - sw, 0));
  const sy = Math.min(Math.max((c.height - sh) / 2 + (py / 100) * (c.height - sh), 0), Math.max(c.height - sh, 0));
  const crop = mk(sw, sh);
  crop.getContext('2d').drawImage(c, sx, sy, sw, sh, 0, 0, crop.width, crop.height);
  x.drawImage(crop.width === W && crop.height === H ? crop : resample(crop, W, H), 0, 0);
  return out;
}

/* ---------- encoding ---------- */
const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const extOf = b => ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }[b.type] || 'bin');
async function withDpi(b, dpi) {
  if (!dpi || b.type !== 'image/jpeg') return b;
  const arr = Lib.jpegSetDpi(new Uint8Array(await b.arrayBuffer()), dpi);
  return new Blob([arr], { type: 'image/jpeg' });
}
/** Encode under a size limit by binary-searching quality, then shrinking dimensions. */
const PRI = { sharp: { qGood: .86, smin: .05 }, bal: { qGood: .68, smin: .05 }, dims: { qGood: .32, smin: .2 } };
async function toTarget(c, kb, type, pri) {
  const target = kb * 1024, base = type === 'image/jpeg' ? flatten(c) : c, cache = new Map();
  const at = s => { const k = s.toFixed(3); if (!cache.has(k)) cache.set(k, s >= .999 ? base : resample(base, base.width * s, base.height * s)); return cache.get(k); };
  // keep the picture sharp: shrink pixels only as far as needed to stay at good quality, then use spare room for quality
  const r = await Lib.fitEncode((s, q) => blobOf(at(s), type, q), target, { smax: 1, qHi: .97, ...(PRI[pri] || PRI.bal) });
  return r.blob;
}
async function encode(c, o) {
  let fmt = o.fmt || 'jpg';
  if (c.alpha && fmt === 'jpg') fmt = 'png';
  if (+o.kb > 0) {
    const type = fmt === 'png' ? 'image/jpeg' : MIME[fmt];
    return withDpi(await toTarget(c, +o.kb, type, o.pri), +o.dpi);
  }
  const src = fmt === 'jpg' ? flatten(c, o.bg || '#ffffff') : c;
  return withDpi(await blobOf(src, MIME[fmt], (+o.q || 92) / 100), +o.dpi);
}
const baseName = f => f.name.replace(/\.[^.]+$/, '');

/* ---------- option fields ---------- */
const F = {
  fmt: (def = 'jpg') => ({ k: 'fmt', label: 'Output:', type: 'radio', def, options: (def === 'auto' ? [['auto', 'Same as input']] : []).concat([['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP']]) }),
  q: { k: 'q', label: 'Quality', type: 'range', adv: true, min: 30, max: 100, def: 92, hide: o => +o.kb > 0 || o.fmt === 'png' },
  kb: { k: 'kb', label: 'Compress Image To Specific Size (Ex. 100kb)', type: 'kbtoggle', def: 0, min: 1 },
  pri: { k: 'pri', label: 'When the size is tight', type: 'select', def: 'bal', hide: o => !(+o.kb > 0), options: [['bal', 'Balanced (recommended)'], ['sharp', 'Keep it sharp (smaller picture)'], ['dims', 'Keep the pixel size (softer)']] },
  dpi: { k: 'dpi', label: 'Set DPI (JPG, blank = keep)', type: 'number', adv: true, def: '', min: 0 },
  bg: { k: 'bg', label: 'Background colour', type: 'color', adv: true, def: '#ffffff' }
};
const outFields = (fmt = 'jpg') => [F.kb, F.pri, F.fmt(fmt), F.q, F.dpi];

const CTA = { compress: 'Compress Image', enlarge: 'Increase Size', resize: 'Resize Image', passport: 'Make Photo', crop: 'Crop Image', rotate: 'Apply', adjust: 'Apply Effect', text: 'Add Text', border: 'Add Border', convert: 'Convert Image', pdf: 'Create PDF', join: 'Join Images', info: 'Check Image', 'i-ocr': 'Read Text',
  'p-compress': 'Compress PDF', 'p-enlarge': 'Increase PDF Size', 'p-merge': 'Merge PDF', 'p-split': 'Split PDF', 'p-delete': 'Delete Pages', 'p-reorder': 'Rearrange Pages', 'p-extract': 'Extract Pages', 'p-rotate': 'Rotate PDF', 'p-crop': 'Crop PDF', 'p-size': 'Change Page Size', 'p-nup': 'Create Sheets', 'p-jpg': 'Convert to Images', 'p-cropimg': 'Crop Image', 'p-text': 'Extract Text', 'p-bw': 'Convert PDF', 'p-unlock': 'Unlock PDF', 'p-text2pdf': 'Create PDF', 'p-text-add': 'Add Text', 'p-sign': 'Sign PDF', 'p-form': 'Fill Form', 'p-highlight': 'Highlight', 'p-redact': 'Redact', 'p-number': 'Add Numbers', 'p-watermark': 'Add Watermark', 'p-label': 'Crop Labels', 'p-word2pdf': 'Convert to PDF', 'p-xls2pdf': 'Convert to PDF', 'p-ppt2pdf': 'Convert to PDF', 'p-epub2pdf': 'Convert to PDF', 'p-2word': 'Convert to Word', 'p-2excel': 'Convert to Excel', 'p-2epub': 'Convert to EPUB', 'p-ocr': 'Run OCR', 'p-protect': 'Protect PDF', 'p-seal': 'Seal PDF', 'p-verify': 'Verify PDF', 'p-edit': 'Open Editor', 'p-pptview': 'Open Presentation' };
const isDocSec = sec => sec === 'pdf' || sec === 'suite';
const ctaFor = t => t.cta || CTA[t.id] || (isDocSec(t.section) ? 'Process PDF' : 'Process Image');
const noteFor = t => t.noteText ? t.noteText : t.multi ? 'Add several files and use the arrows on each file to change their order.' : (isDocSec(t.section) ? 'You can add many PDF files at once. Everything stays on your device.' : 'You can process many images at once. Everything stays on your device.');
const SIZE_PRESETS = [
  ['Custom', ''], ['Passport 35 x 45 mm', '35|45|mm'], ['Passport 2 x 2 in', '2|2|in'], ['Photo 3.5 x 4.5 cm', '3.5|4.5|cm'],
  ['Signature 6 x 2 cm', '6|2|cm'], ['Signature 50 x 20 mm', '50|20|mm'], ['Photo 3 x 4 in', '3|4|in'], ['Photo 4 x 6 in', '4|6|in'],
  ['A4 210 x 297 mm', '210|297|mm'], ['600 x 600 px', '600|600|px'], ['Instagram 1080 x 1080', '1080|1080|px'],
  ['WhatsApp DP 500 x 500', '500|500|px'], ['YouTube banner 2560 x 1440', '2560|1440|px'], ['Full HD 1920 x 1080', '1920|1080|px']
];
const presetField = { k: 'preset', label: 'Preset size', type: 'select', adv: true, def: '', options: SIZE_PRESETS.map(([l, v]) => [v, l]), apply: (v, set) => { if (v) { const [w, h, u] = v.split('|'); set('w', +w); set('h', +h); set('u', u); } } };

/* ---------- tools ---------- */
const TOOLS = [
  {
    id: 'compress', group: 'Size', name: 'Compress to KB', desc: 'Shrink images to an exact maximum size (e.g. 50 KB for forms).',
    fields: [{ k: 'kb', label: 'Target size (KB)', type: 'number', def: 50, min: 1 }, { ...F.pri, hide: null }, F.fmt('jpg'), F.dpi],
    dynamic: async files => {
      const f = files[0]; if (!f) return [];
      const kb = Math.round(f.size / 1024), want = +S.o.kb || 50;
      if (!S.kbTouched && kb > 400) S.o.kb = Math.max(100, Math.round(kb * .4 / 50) * 50);   // a sensible start instead of crushing a big photo to 50 KB
      const now = +S.o.kb || want;
      return [{ k: 'note-kbhint', type: 'note', label: 'Your photo is ' + (kb >= 1024 ? (kb / 1024).toFixed(1) + ' MB' : kb + ' KB') + '. ' + (now < kb * .08 ? 'A target of ' + now + ' KB is very small for it, so the picture will look soft. Use a larger number for a sharper photo, or keep it only if the portal demands it.' : 'This target keeps it sharp. Lower it only if the portal asks for less.') }];
    },
    async one(c) { return c; }
  },
  {
    id: 'enlarge', group: 'Size', name: 'Increase size in KB', desc: 'Pad a JPG up to a minimum size (for portals that demand 100 KB+).',
    fields: [{ k: 'kb', label: 'Minimum size (KB)', type: 'number', def: 100, min: 1 }],
    async raw(c, o, f) {
      let b = await blobOf(c, 'image/jpeg', .98);
      const need = o.kb * 1024 - b.size;
      if (need > 0) b = new Blob([b, new Uint8Array(need)], { type: 'image/jpeg' });
      return { blob: b, name: baseName(f) + '_' + o.kb + 'kb.jpg' };
    }
  },
  {
    id: 'resize', group: 'Size', name: 'Resize (px / cm / mm / in)', desc: 'Exact dimensions in any unit, with presets for common forms.',
    cta: 'Resize Image',
    fields: [{ k: 'keep', label: 'Maintain Aspect Ratio', type: 'checkbox', def: true },
      { k: 'w', label: 'Width', type: 'number', def: 800, min: 0.1, step: 'any', row: 'wh', sep: '×', apply: (v, set) => { if (S.o.keep && S.ratio && +v) set('h', +(v / S.ratio).toFixed(S.o.u === 'px' ? 0 : 2)); } },
      { k: 'h', label: 'Height', type: 'number', def: 800, min: 0.1, step: 'any', row: 'wh', apply: (v, set) => { if (S.o.keep && S.ratio && +v) set('w', +(v * S.ratio).toFixed(S.o.u === 'px' ? 0 : 2)); } },
      { k: 'u', label: 'Unit', type: 'select', def: 'px', row: 'wh', options: [['px', 'PX'], ['cm', 'CM'], ['mm', 'MM'], ['in', 'Inches']] },
      { k: 'rdpi', label: 'DPI (for cm/mm/in)', type: 'number', adv: true, def: 300, min: 50, hide: o => o.u === 'px' },
      { k: 'mode', label: 'Fit mode (when not keeping ratio)', type: 'select', adv: true, def: 'stretch', options: [['stretch', 'Exact size (stretch)'], ['fit', 'Keep ratio, fit inside'], ['fill', 'Keep ratio, fill and crop'], ['pad', 'Keep ratio, add background']], hide: o => o.keep },
      { ...F.bg, hide: o => o.mode !== 'pad' || o.keep }, presetField, ...outFields('jpg')],
    async one(c, o) {
      const W = Lib.toPx(+o.w, o.u, +o.rdpi); let H = Lib.toPx(+o.h, o.u, +o.rdpi);
      if (o.keep) H = W * c.height / c.width;
      o.dpi = o.dpi || (o.u === 'px' ? '' : o.rdpi);
      return sizeTo(c, W, H, o.keep ? 'stretch' : o.mode, o.bg);
    }
  },
  {
    id: 'passport', group: 'Photo', name: 'Passport / ID photo', desc: 'Crop to size, set background, and print a sheet of copies.',
    fields: [{ ...presetField, def: '35|45|mm', options: [['35|45|mm', 'India / UK / EU 35 x 45 mm'], ['2|2|in', 'USA 2 x 2 in'], ['3.5|4.5|cm', '3.5 x 4.5 cm'], ['33|48|mm', 'China 33 x 48 mm'], ['40|60|mm', 'Visa 40 x 60 mm'], ['25|35|mm', 'Small 25 x 35 mm']], apply: (v, set) => { const [w, h, u] = v.split('|'); set('w', +w); set('h', +h); set('u', u); } },
      { k: 'u', label: 'Unit', type: 'select', def: 'mm', options: [['mm', 'mm'], ['cm', 'cm'], ['in', 'inches']] },
      { k: 'w', label: 'Width', type: 'number', def: 35, step: 'any' }, { k: 'h', label: 'Height', type: 'number', def: 45, step: 'any' },
      { k: 'zoom', label: 'Zoom', type: 'range', min: 100, max: 250, def: 100 },
      { k: 'px', label: 'Move left / right', type: 'range', min: -50, max: 50, def: 0 },
      { k: 'py', label: 'Move up / down', type: 'range', min: -50, max: 50, def: 0 },
      { ...F.bg, label: 'Background (fills empty areas)' },
      { k: 'sheet', label: 'Print sheet', type: 'select', def: 'none', options: [['none', 'Single photo'], ['4x6', '4 x 6 in sheet'], ['a4', 'A4 sheet'], ['5x7', '5 x 7 in sheet']] },
      { k: 'border', label: 'Thin cut-guide border', type: 'checkbox', def: true, hide: o => o.sheet === 'none' },
      F.fmt('jpg')],
    async one(c, o) {
      const W = Lib.toPx(+o.w, o.u, 300), H = Lib.toPx(+o.h, o.u, 300);
      const photo = sizeTo(c, W, H, 'fill', o.bg, o.zoom / 100, +o.px, +o.py);
      o.dpi = 300; o.q = 95;
      if (o.sheet === 'none') return photo;
      const dim = { '4x6': [1200, 1800], 'a4': [2480, 3508], '5x7': [1500, 2100] }[o.sheet];
      const sheet = mk(dim[0], dim[1]), x = sheet.getContext('2d'), gap = 20;
      x.fillStyle = '#fff'; x.fillRect(0, 0, sheet.width, sheet.height);
      const cols = Math.max(1, Math.floor((sheet.width - gap) / (photo.width + gap))), rows = Math.max(1, Math.floor((sheet.height - gap) / (photo.height + gap)));
      const ox = (sheet.width - (cols * (photo.width + gap) - gap)) / 2, oy = (sheet.height - (rows * (photo.height + gap) - gap)) / 2;
      for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
        const X = ox + k * (photo.width + gap), Y = oy + r * (photo.height + gap);
        x.drawImage(photo, X, Y);
        if (o.border) { x.strokeStyle = '#999'; x.lineWidth = 1; x.strokeRect(X + .5, Y + .5, photo.width - 1, photo.height - 1); }
      }
      return sheet;
    },
    suffix: '_passport'
  },
  {
    id: 'crop', group: 'Edit', name: 'Crop', desc: 'Drag on the preview to choose the area. Applies to all files.',
    fields: [{ k: 'ratio', label: 'Aspect ratio', type: 'select', def: '0', options: [['0', 'Free'], ['1', '1:1 Square'], ['0.8', '4:5'], ['0.75', '3:4'], ['1.3333', '4:3'], ['1.7778', '16:9'], ['0.7778', '35:45']], apply: () => cropDefault() },
      { k: 'shape', label: 'Shape', type: 'select', def: 'rect', options: [['rect', 'Rectangle'], ['circle', 'Circle / ellipse (PNG)']] }, ...outFields('auto')],
    preview: true,
    async one(c, o) {
      const r = S.crop, sx = r.x * c.width, sy = r.y * c.height, sw = Math.max(1, r.w * c.width), sh = Math.max(1, r.h * c.height);
      const out = mk(sw, sh), x = out.getContext('2d');
      if (o.shape === 'circle') { x.beginPath(); x.ellipse(sw / 2, sh / 2, sw / 2, sh / 2, 0, 0, Math.PI * 2); x.clip(); out.alpha = true; }
      x.drawImage(c, sx, sy, sw, sh, 0, 0, sw, sh);
      return out;
    }
  },
  {
    id: 'rotate', group: 'Edit', name: 'Rotate / Flip', desc: 'Rotate by any angle or mirror the image.',
    fields: [{ k: 'act', label: 'Action', type: 'select', def: 'cw', options: [['cw', 'Rotate 90° right'], ['ccw', 'Rotate 90° left'], ['180', 'Rotate 180°'], ['fh', 'Flip horizontal'], ['fv', 'Flip vertical'], ['any', 'Custom angle']] },
      { k: 'ang', label: 'Angle (degrees)', type: 'number', def: 15, step: 'any', hide: o => o.act !== 'any' }, { ...F.bg, hide: o => o.act !== 'any' }, ...outFields('auto')],
    async one(c, o) {
      let rad = { cw: 90, ccw: -90, '180': 180, any: +o.ang }[o.act];
      if (rad === undefined) rad = 0;
      rad = rad * Math.PI / 180;
      const w = c.width, h = c.height;
      const nw = Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad)), nh = Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad));
      const out = mk(o.act === 'fh' || o.act === 'fv' ? w : nw, o.act === 'fh' || o.act === 'fv' ? h : nh), x = out.getContext('2d');
      if (o.act === 'any') { x.fillStyle = o.bg; x.fillRect(0, 0, out.width, out.height); }
      x.translate(out.width / 2, out.height / 2);
      if (o.act === 'fh') x.scale(-1, 1); else if (o.act === 'fv') x.scale(1, -1); else x.rotate(rad);
      x.drawImage(c, -w / 2, -h / 2);
      return out;
    }
  },
  {
    id: 'adjust', group: 'Edit', name: 'Filters & Adjust', desc: 'Black & white, sepia, blur, pixelate, brightness, contrast.',
    fields: [{ k: 'fx', label: 'Effect', type: 'select', def: 'none', options: [['none', 'None'], ['gray', 'Grayscale'], ['bw', 'Pure black & white'], ['sepia', 'Sepia'], ['invert', 'Invert'], ['blur', 'Blur'], ['pixel', 'Pixelate']] },
      { k: 'amt', label: 'Effect strength', type: 'range', min: 1, max: 60, def: 12, hide: o => !['blur', 'pixel', 'bw'].includes(o.fx) },
      { k: 'br', label: 'Brightness', type: 'range', min: 40, max: 200, def: 100 }, { k: 'ct', label: 'Contrast', type: 'range', min: 40, max: 200, def: 100 },
      { k: 'sat', label: 'Saturation', type: 'range', min: 0, max: 250, def: 100 }, ...outFields('auto')],
    async one(c, o) {
      const out = mk(c.width, c.height), x = out.getContext('2d');
      const f = [`brightness(${o.br}%)`, `contrast(${o.ct}%)`, `saturate(${o.sat}%)`];
      if (o.fx === 'gray') f.push('grayscale(1)'); if (o.fx === 'sepia') f.push('sepia(1)'); if (o.fx === 'invert') f.push('invert(1)');
      if (o.fx === 'blur') f.push(`blur(${o.amt * Math.max(c.width, c.height) / 1000}px)`);
      x.filter = f.join(' ');
      if (o.fx === 'pixel') {
        const s = Math.max(2, Math.round(o.amt * Math.max(c.width, c.height) / 400));
        const t = mk(c.width / s, c.height / s); t.getContext('2d').drawImage(c, 0, 0, t.width, t.height);
        x.imageSmoothingEnabled = false; x.drawImage(t, 0, 0, out.width, out.height);
      } else x.drawImage(c, 0, 0);
      x.filter = 'none';
      if (o.fx === 'bw') {
        const d = x.getImageData(0, 0, out.width, out.height), p = d.data, th = 255 - o.amt * 3.2;
        for (let i = 0; i < p.length; i += 4) { const v = .299 * p[i] + .587 * p[i + 1] + .114 * p[i + 2] > th ? 255 : 0; p[i] = p[i + 1] = p[i + 2] = v; }
        x.putImageData(d, 0, 0);
      }
      return out;
    }
  },
  {
    id: 'text', group: 'Edit', name: 'Watermark / Add text', desc: 'Stamp a name, date or watermark on photos.',
    fields: [{ k: 'text', label: 'Text', type: 'text', def: 'Name  01-01-2000' },
      { k: 'size', label: 'Size (% of width)', type: 'range', min: 2, max: 40, def: 8 },
      { k: 'color', label: 'Colour', type: 'color', def: '#ffffff' },
      { k: 'op', label: 'Opacity', type: 'range', min: 5, max: 100, def: 85 },
      { k: 'pos', label: 'Position', type: 'select', def: 'br', options: [['tl', 'Top left'], ['tc', 'Top centre'], ['tr', 'Top right'], ['ml', 'Middle left'], ['mc', 'Centre'], ['mr', 'Middle right'], ['bl', 'Bottom left'], ['bc', 'Bottom centre'], ['br', 'Bottom right']], hide: o => o.tile },
      { k: 'rot', label: 'Rotation', type: 'range', min: -90, max: 90, def: 0 },
      { k: 'tile', label: 'Repeat across the image', type: 'checkbox', def: false },
      { k: 'bar', label: 'Dark strip behind text', type: 'checkbox', def: true, hide: o => o.tile }, ...outFields('auto')],
    async one(c, o) {
      const out = mk(c.width, c.height), x = out.getContext('2d');
      x.drawImage(c, 0, 0);
      const fs = Math.max(8, c.width * o.size / 100);
      x.font = `700 ${fs}px system-ui, "Segoe UI", Roboto, sans-serif`;
      x.textBaseline = 'middle';
      const tw = x.measureText(o.text).width, pad = fs * .4;
      const draw = (cx, cy) => {
        x.save(); x.translate(cx, cy); x.rotate(o.rot * Math.PI / 180); x.globalAlpha = o.op / 100;
        if (o.bar && !o.tile) { x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(-tw / 2 - pad, -fs / 2 - pad / 2, tw + pad * 2, fs + pad); }
        x.fillStyle = o.color; x.textAlign = 'center'; x.fillText(o.text, 0, 0); x.restore();
      };
      if (o.tile) {
        const gx = tw + fs * 2, gy = fs * 3;
        for (let r = 0, y = gy / 2; y < c.height + gy; y += gy, r++) for (let X = (r % 2 ? gx / 2 : 0); X < c.width + gx; X += gx) draw(X, y);
      } else {
        const m = fs * .6 + pad, p = o.pos;
        const cx = p[1] === 'l' ? tw / 2 + m : p[1] === 'r' ? c.width - tw / 2 - m : c.width / 2;
        const cy = p[0] === 't' ? fs / 2 + m : p[0] === 'b' ? c.height - fs / 2 - m : c.height / 2;
        draw(cx, cy);
      }
      return out;
    }
  },
  {
    id: 'border', group: 'Edit', name: 'Border / Background', desc: 'Add a border or put transparent images on a solid colour.',
    fields: [{ k: 'bw', label: 'Border width (px)', type: 'number', def: 20, min: 0 }, { ...F.bg, k: 'bc', label: 'Border / background colour' }, ...outFields('auto')],
    async one(c, o) {
      const b = +o.bw, out = mk(c.width + b * 2, c.height + b * 2), x = out.getContext('2d');
      x.fillStyle = o.bc; x.fillRect(0, 0, out.width, out.height); x.drawImage(c, b, b);
      return out;
    }
  },
  {
    id: 'watermark', group: 'Edit', name: 'Watermark', desc: 'Stamp your name or logo text on every photo, in a corner or repeated across the picture.',
    fields: [{ k: 'txt', label: 'Watermark text', type: 'text', def: '© Your name' },
      { k: 'pos', label: 'Position', type: 'select', def: 'br', options: [['br', 'Bottom right'], ['bl', 'Bottom left'], ['tr', 'Top right'], ['tl', 'Top left'], ['c', 'Centre'], ['tile', 'Repeat across picture']] },
      { k: 'size', label: 'Size (% of width)', type: 'range', min: 3, max: 40, def: 8 },
      { k: 'op', label: 'Opacity (%)', type: 'range', min: 10, max: 100, def: 55 },
      { k: 'col', label: 'Colour', type: 'select', def: 'w', options: [['w', 'White'], ['k', 'Black']] }, ...outFields('auto')],
    async one(c, o) {
      const out = mk(c.width, c.height), x = out.getContext('2d'); x.drawImage(c, 0, 0);
      const fs = Math.max(10, Math.round(c.width * (+o.size || 8) / 100)), t = String(o.txt || '').trim(); if (!t) return out;
      x.font = '700 ' + fs + 'px sans-serif'; x.globalAlpha = (+o.op || 55) / 100; x.textBaseline = 'middle';
      const light = o.col !== 'k', paint = (px, py) => { x.lineWidth = Math.max(1, fs / 14); x.strokeStyle = light ? 'rgba(0,0,0,.45)' : 'rgba(255,255,255,.45)'; x.strokeText(t, px, py); x.fillStyle = light ? '#fff' : '#000'; x.fillText(t, px, py); };
      const tw = x.measureText(t).width, m = fs * .6;
      if (o.pos === 'tile') { x.save(); x.translate(c.width / 2, c.height / 2); x.rotate(-Math.PI / 6); x.textAlign = 'center'; const d = Math.hypot(c.width, c.height); for (let yy = -d / 2; yy < d / 2; yy += fs * 3.2) for (let xx = -d / 2; xx < d / 2; xx += tw + fs * 2.5) { x.textAlign = 'left'; paint(xx, yy); } x.restore(); }
      else { x.textAlign = 'left'; const px = o.pos.includes('l') ? m : o.pos === 'c' ? (c.width - tw) / 2 : c.width - tw - m, py = o.pos.includes('t') ? fs / 2 + m : o.pos === 'c' ? c.height / 2 : c.height - fs / 2 - m; paint(px, py); }
      x.globalAlpha = 1; return out;
    }
  },
  {
    id: 'privacy', group: 'Edit', name: 'Blur / pixelate (hide details)', desc: 'Hide faces, numbers or addresses: blur or pixelate a chosen area of every photo.',
    fields: [{ k: 'mode', label: 'Style', type: 'select', def: 'pix', options: [['pix', 'Pixelate'], ['blur', 'Blur']] },
      { k: 'x', label: 'Area left (%)', type: 'range', min: 0, max: 100, def: 25 }, { k: 'y', label: 'Area top (%)', type: 'range', min: 0, max: 100, def: 25 },
      { k: 'w', label: 'Area width (%)', type: 'range', min: 5, max: 100, def: 50 }, { k: 'h', label: 'Area height (%)', type: 'range', min: 5, max: 100, def: 30 },
      { k: 'str', label: 'Strength', type: 'range', min: 1, max: 10, def: 6 }, ...outFields('auto')],
    async one(c, o) {
      const out = mk(c.width, c.height), x = out.getContext('2d'); x.drawImage(c, 0, 0);
      const rx = Math.round(c.width * o.x / 100), ry = Math.round(c.height * o.y / 100), rw = Math.min(c.width - rx, Math.round(c.width * o.w / 100)), rh = Math.min(c.height - ry, Math.round(c.height * o.h / 100));
      if (rw < 2 || rh < 2) return out;
      const st = +o.str || 6, part = mk(rw, rh); part.getContext('2d').drawImage(c, rx, ry, rw, rh, 0, 0, rw, rh);
      x.save(); x.beginPath(); x.rect(rx, ry, rw, rh); x.clip();
      if (o.mode === 'blur') { x.filter = 'blur(' + Math.max(2, Math.max(rw, rh) * st / 120) + 'px)'; x.drawImage(part, rx, ry); x.filter = 'none'; }
      else { const f = Math.max(2, Math.round(Math.max(rw, rh) * st / 200)), sm = mk(Math.max(1, Math.round(rw / f)), Math.max(1, Math.round(rh / f))); sm.getContext('2d').drawImage(part, 0, 0, sm.width, sm.height); x.imageSmoothingEnabled = false; x.drawImage(sm, 0, 0, sm.width, sm.height, rx, ry, rw, rh); }
      x.restore(); return out;
    }
  },
  {
    id: 'effects', group: 'Edit', name: 'Photo effects', desc: 'Apply a look to many photos at once: black & white, sepia, vivid, vintage and more.',
    fields: [{ k: 'fx', label: 'Effect', type: 'select', def: 'bw', options: [['bw', 'Black & white'], ['sepia', 'Sepia'], ['vivid', 'Vivid'], ['fade', 'Faded'], ['cool', 'Cool'], ['warm', 'Warm'], ['drama', 'Dramatic'], ['sharp', 'Sharpen']] },
      { k: 'amt', label: 'Strength (%)', type: 'range', min: 10, max: 100, def: 100 }, ...outFields('auto')],
    async one(c, o) {
      const FX = { bw: 'grayscale(1) contrast(1.1)', sepia: 'sepia(.85)', vivid: 'saturate(1.5) contrast(1.08)', fade: 'contrast(.85) brightness(1.12) saturate(.85)', cool: 'hue-rotate(-12deg) saturate(1.15) brightness(1.03)', warm: 'sepia(.3) saturate(1.3) hue-rotate(-8deg)', drama: 'contrast(1.35) saturate(1.15) brightness(.92)', sharp: 'contrast(1.05)' };
      const out = mk(c.width, c.height), x = out.getContext('2d'); x.drawImage(c, 0, 0);
      x.globalAlpha = (+o.amt || 100) / 100; x.filter = FX[o.fx] || ''; x.drawImage(c, 0, 0); x.filter = 'none'; x.globalAlpha = 1;
      if (o.fx === 'sharp') { const w = out.width, h = out.height, im = x.getImageData(0, 0, w, h), s = im.data, d = new Uint8ClampedArray(s), r = w * 4, a = .35 + (+o.amt || 100) / 100 * .5; for (let y = 1; y < h - 1; y++) { let p = y * r + 4; for (let i = 1; i < w - 1; i++, p += 4) for (let k = 0; k < 3; k++) { const q = p + k; d[q] = s[q] + a * (4 * s[q] - s[q - 4] - s[q + 4] - s[q - r] - s[q + r]); } } im.data.set(d); x.putImageData(im, 0, 0); }
      return out;
    }
  },
  {
    id: 'convert', group: 'Convert', name: 'Convert / Strip metadata', desc: 'JPG, PNG, WebP (also HEIC/AVIF where your device can open them). Re-encoding removes EXIF/GPS.',
    fields: outFields('jpg'),
    async one(c) { return c; }
  },
  {
    id: 'pdf', section: 'both', group: 'Convert', name: 'Images to PDF', desc: 'Combine all images into one PDF, one per page.', multi: true,
    fields: [{ k: 'page', label: 'Page size', type: 'select', def: 'a4', options: [['a4', 'A4'], ['letter', 'US Letter'], ['fit', 'Same as image']] },
      { k: 'mm', label: 'Margin (mm)', type: 'number', def: 10, min: 0, hide: o => o.page === 'fit' },
      { k: 'q', label: 'Image quality', type: 'range', min: 30, max: 100, def: 92 },
      { k: 'maxpx', label: 'Max image side (px, 0 = keep)', type: 'number', def: 3200, min: 0 }],
    async multiRun(imgs, o) {
      const pages = [];
      for (const { c } of imgs) {
        let cc = c;
        if (+o.maxpx > 0 && Math.max(c.width, c.height) > +o.maxpx) { const s = +o.maxpx / Math.max(c.width, c.height); cc = resample(c, c.width * s, c.height * s); }
        const jpeg = new Uint8Array(await (await blobOf(flatten(cc), 'image/jpeg', o.q / 100)).arrayBuffer());
        let pw, ph, x, y, dw, dh;
        if (o.page === 'fit') { pw = dw = cc.width * .75; ph = dh = cc.height * .75; x = y = 0; } else {
          const sz = o.page === 'a4' ? [595.28, 841.89] : [612, 792]; const m = o.mm * 2.8346;
          [pw, ph] = (cc.width > cc.height) ? [sz[1], sz[0]] : sz;
          const s = Math.min((pw - 2 * m) / cc.width, (ph - 2 * m) / cc.height);
          dw = cc.width * s; dh = cc.height * s; x = (pw - dw) / 2; y = (ph - dh) / 2;
        }
        pages.push({ jpeg, w: cc.width, h: cc.height, pw, ph, x, y, dw, dh });
      }
      return [{ blob: Lib.buildPdf(pages), name: 'images.pdf' }];
    }
  },
  {
    id: 'join', group: 'Convert', name: 'Join images', desc: 'Stitch images side by side or top to bottom.', multi: true,
    fields: [{ k: 'dir', label: 'Direction', type: 'select', def: 'v', options: [['v', 'Vertical'], ['h', 'Horizontal']] },
      { k: 'gap', label: 'Gap (px)', type: 'number', def: 0, min: 0 }, F.bg, ...outFields('jpg')],
    async multiRun(imgs, o) {
      const v = o.dir === 'v', gap = +o.gap;
      const side = v ? Math.max(...imgs.map(i => i.c.width)) : Math.max(...imgs.map(i => i.c.height));
      const parts = imgs.map(({ c }) => { const s = side / (v ? c.width : c.height); return resample(c, c.width * s, c.height * s); });
      const total = parts.reduce((a, p) => a + (v ? p.height : p.width), 0) + gap * (parts.length - 1);
      const out = mk(v ? side : total, v ? total : side), x = out.getContext('2d');
      x.fillStyle = o.bg; x.fillRect(0, 0, out.width, out.height);
      let pos = 0; parts.forEach(p => { x.drawImage(p, v ? 0 : pos, v ? pos : 0); pos += (v ? p.height : p.width) + gap; });
      const b = await encode(out, o);
      return [{ blob: b, name: 'joined.' + extOf(b) }];
    }
  },
  {
    id: 'info', group: 'Convert', name: 'Image info / DPI check', desc: 'Dimensions, file size, type and DPI.',
    fields: [],
    async info(c, o, f) {
      const dpi = f.type === 'image/jpeg' ? Lib.jpegGetDpi(new Uint8Array(await f.arrayBuffer())) : null;
      return `${c.width} x ${c.height} px  |  ${Lib.fmtSize(f.size)}  |  ${f.type || 'unknown'}  |  DPI: ${dpi || 'not stored'}  |  ${(c.width / c.height).toFixed(3)}:1  |  ${(c.width * c.height / 1e6).toFixed(2)} MP`;
    }
  },
  {
    id: 'circle', group: 'Edit', name: 'Circle / rounded crop', desc: 'Cut the picture into a circle or give it rounded corners (transparent PNG).',
    fields: [{ k: 'shape', label: 'Shape', type: 'select', def: 'circle', options: [['circle', 'Circle'], ['round', 'Rounded corners']] },
      { k: 'rad', label: 'Corner roundness (%)', type: 'number', def: 20, min: 1, max: 50, hide: o => o.shape !== 'round' }, ...outFields('png')],
    async one(c, o) {
      const side = o.shape === 'circle' ? Math.min(c.width, c.height) : 0, w = side || c.width, h = side || c.height, out = mk(w, h), x = out.getContext('2d');
      const r = o.shape === 'circle' ? w / 2 : Math.min(w, h) * Math.min(50, Math.max(1, +o.rad || 20)) / 100;
      x.beginPath(); x.moveTo(r, 0); x.arcTo(w, 0, w, h, r); x.arcTo(w, h, 0, h, r); x.arcTo(0, h, 0, 0, r); x.arcTo(0, 0, w, 0, r); x.closePath(); x.clip();
      x.drawImage(c, (w - c.width) / 2, (h - c.height) / 2);
      return out;
    }
  },
  {
    id: 'palette', group: 'Convert', name: 'Colour palette from image', desc: 'Find the main colours of a picture, with their HEX codes.',
    fields: [{ k: 'n', label: 'How many colours', type: 'number', def: 6, min: 2, max: 12 }],
    async info(c, o) {
      const s = resample(c, Math.min(64, c.width), Math.min(64, c.height)), d = s.getContext('2d').getImageData(0, 0, s.width, s.height).data, bins = new Map();
      for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; const k = ((d[i] >> 5) << 6) | ((d[i + 1] >> 5) << 3) | (d[i + 2] >> 5), b = bins.get(k) || [0, 0, 0, 0]; b[0]++; b[1] += d[i]; b[2] += d[i + 1]; b[3] += d[i + 2]; bins.set(k, b); }
      const tot = [...bins.values()].reduce((a, b) => a + b[0], 0) || 1, hex = v => Math.round(v).toString(16).padStart(2, '0');
      return [...bins.values()].sort((a, b) => b[0] - a[0]).slice(0, Math.max(2, Math.min(12, +o.n || 6))).map(b => `#${hex(b[1] / b[0])}${hex(b[2] / b[0])}${hex(b[3] / b[0])}  (${Math.round(b[0] * 100 / tot)}%)`).join('\n');
    }
  },
  {
    id: 'qrread', group: 'Convert', name: 'Read QR code from image', desc: 'Find and read QR codes and barcodes in a photo or screenshot.',
    fields: [],
    async info(c) {
      if (!('BarcodeDetector' in window)) throw new Error('This browser cannot read QR codes. Try Chrome or Edge, or the Android app.');
      const found = await new BarcodeDetector().detect(c);
      if (!found.length) return 'No QR code or barcode found. Try a sharper, closer photo.';
      return found.map((r, i) => `${found.length > 1 ? (i + 1) + '. ' : ''}${r.format}: ${r.rawValue}`).join('\n');
    }
  },
  {
    id: 'base64', group: 'Convert', name: 'Image to Base64', desc: 'Turn an image into a Base64 text string for web pages and apps.',
    fields: [],
    async info(c, o, f) {
      const buf = new Uint8Array(await f.arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      const b = btoa(bin), uri = `data:${f.type || 'application/octet-stream'};base64,${b}`;
      return uri.length > 60000 ? uri.slice(0, 60000) + '\n... (shortened; the picture is large. Use a smaller image for the whole string)' : uri;
    }
  }
];

/* ---------- UI: sidebar / options ---------- */
function buildSidebar() {
  const nav = $('#nav'); nav.textContent = '';
  const q = ($('#search').value || '').trim().toLowerCase();
  nav.append(el('button', { className: 'nav-btn' + (!S.tool ? ' on' : ''), id: 'nav-all', textContent: 'All ' + ({ img: 'image', pdf: 'PDF', more: 'quick', suite: 'PDF suite', studio: 'Studio', bgs: 'background', bio: 'biodata' }[S.section]) + ' tools', onclick: showCatalog }));
  { const sq = $('#search'); if (sq) sq.style.display = S.section === 'bio' ? 'none' : ''; }
  { const cs = $('#catsearch'); if (cs) { cs.dataset.off = S.section === 'bio' ? '1' : ''; if (cs.value !== ($('#search').value || '')) cs.value = $('#search').value || ''; } }
  if (S.section === 'bio' && window.bioSidebar && window.GANESHA) { nav.textContent = ''; window.bioSidebar(nav, () => { buildSidebar(); $('#sidebar').classList.remove('open'); }); return; }
  const list = TOOLS.filter(t => (t.section === S.section || (t.section === 'both' && (S.section === 'img' || S.section === 'pdf'))) && (!q || (t.name + ' ' + t.desc).toLowerCase().includes(q)));
  const ORDER = ['Resize to a size', 'Compress to a file size', 'Passport & ID photos', 'Exam photos & signatures', 'Signature makers', 'Effects', 'Retouch & blur', 'DPI & quality', 'Combine & layout', 'Compress & Resize', 'Size', 'Merge & Split', 'Organize', 'Photo', 'Edit', 'Edit, Sign & Fill', 'Stamp & Number', 'Convert from PDF', 'Convert to PDF', 'Convert', 'Shipping labels', ...(typeof SUITE_ORDER !== 'undefined' ? SUITE_ORDER : [])];
  [...new Set(list.map(t => t.group))].sort((a, b) => S.section === 'suite' ? SUITE_ORDER.indexOf(a) - SUITE_ORDER.indexOf(b) : S.section === 'studio' ? STUDIO_ORDER.indexOf(a) - STUDIO_ORDER.indexOf(b) : S.section === 'bgs' ? BGS_ORDER.indexOf(a) - BGS_ORDER.indexOf(b) : ORDER.indexOf(a) - ORDER.indexOf(b)).forEach(g => {
    nav.append(el('h4', { textContent: g }));
    list.filter(t => t.group === g).forEach(t => nav.append(el('button', { className: 'nav-btn' + (S.tool === t ? ' on' : ''), id: 'nav-' + t.id, textContent: t.name, onclick: () => selectTool(t.id) })));
  });
  if (!list.length) nav.append(el('p', { className: 'muted', textContent: 'No tools match.' }));
}
function setSection(sec) {
  S.bank[S.section] = S.files;
  S.section = sec; S.files = S.bank[sec];
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.sec === sec));
  $('#picker').accept = isDocSec(sec) ? 'application/pdf,.pdf,image/*,.docx,.xlsx,.xlsm,.xls,.csv,.pptx,.epub,.doc,.odt,.rtf' : 'image/*,.heic,.heif,.avif,.jfif';
  $('#search').value = '';
  buildSidebar();
  renderFiles();
  S.catFilter = ''; showCatalog();
  window.PK && PK.view && PK.view('section:' + sec);
}
function selectTool(id) {
  S.tool = TOOLS.find(t => t.id === id);
  if (!S.tool.base) S.tool.base = S.tool.fields.slice();
  S.o = {}; S.kbTouched = false;
  S.tool.fields = S.tool.base.slice(); S.tool.fields.forEach(f => S.o[f.k] = f.def);
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('on', b.id === 'nav-' + id));
  $('#tool-title').textContent = S.tool.title || S.tool.name;
  $('#tool-desc').textContent = S.tool.desc; $('#tool-desc').hidden = !!S.tool.inline; $('#toolview').classList.toggle('inl', !!S.tool.inline);
  $('#catalog').hidden = true; $('#toolview').hidden = false; $('#back').hidden = false; $('#back').textContent = '← All ' + ({ img: 'image', pdf: 'PDF', more: 'quick', suite: 'PDF suite', studio: 'Studio', bgs: 'background', bio: 'biodata' }[S.section]) + ' tools';
  $('#drop').hidden = !!S.tool.noFiles; $('#picker').accept = S.tool.pdfIn ? 'application/pdf,.pdf' : (isDocSec(S.section) ? 'application/pdf,.pdf,image/*,.docx,.xlsx,.xlsm,.xls,.csv,.pptx,.epub,.doc,.odt,.rtf' : 'image/*,.heic,.heif,.avif,.jfif');
  $('#run').textContent = ctaFor(S.tool); $('#note-text').textContent = noteFor(S.tool);
  $('#sidebar').classList.remove('open');
  renderOptions(); afterFiles(); renderFiles();
  if (S.tool.id === 'resize' && S.o.keep && S.ratio && S.files.length) S.set('h', Math.round(+S.o.w / S.ratio));
  $('#crop-wrap').hidden = !S.tool.preview;
  if (S.tool.preview) { cropDefault(); drawCrop(); }
  S.results = []; renderResults();
  updateRunState();
  window.PK && PK.open(S.tool.id, S.section);
}
function renderOptions() {
  const box = $('#options'); box.textContent = '';
  const refs = [], moreBox = el('div', { className: 'orow' }), more = el('details', { className: 'more' }, el('summary', { textContent: 'More options' }), moreBox);
  const setVal = (k, v) => { S.o[k] = v; const r = refs.find(x => x.f.k === k); if (r && r.input && r.input.tagName) r.input.value = v; if (r && r.out) r.out.textContent = v; };
  S.set = setVal;
  const refresh = () => refs.forEach(r => r.node.hidden = !!(r.f.hide && r.f.hide(S.o)));
  const changed = (f, v, out) => { S.o[f.k] = v; if (f.k === 'kb') { S.kbTouched = true; } if (out) out.textContent = v; if (f.apply) f.apply(v, setVal); refresh(); if (S.tool.preview) drawCrop(); };
  const fbox = (f, input, out) => { const sp = el('span', { className: 'fl', textContent: f.label }); if (out) sp.append(' ', out); return el('label', { className: 'fbox' + (f.wide ? ' wide' : '') }, sp, input); };
  let row = null, rowKey = null;
  S.tool.fields.forEach(f => {
    if (f.type === 'note') { box.append(el('div', { className: 'note', textContent: f.label })); return; }
    if (S.o[f.k] === undefined) S.o[f.k] = f.def;
    if (f.type === 'hidden') return;
    const cur = S.o[f.k]; let node, input, out = null;
    if (f.type === 'checkbox') {
      input = el('input', { type: 'checkbox', checked: !!cur }); input.onchange = () => changed(f, input.checked);
      node = el('label', { className: 'chk' }, el('span', { textContent: f.label }), input);
    } else if (f.type === 'radio') {
      const name = 'r_' + f.k; node = el('div', { className: 'radios' }, el('span', { textContent: f.label }));
      f.options.forEach(([v, l]) => { const r = el('input', { type: 'radio', name, value: v, checked: v === cur }); r.onchange = () => { if (r.checked) changed(f, v); }; node.append(el('label', {}, r, l)); });
      input = null;
    } else if (f.type === 'kbtoggle') {
      const chk = el('input', { type: 'checkbox', checked: +cur > 0 }), num = el('input', { type: 'number', value: +cur > 0 ? cur : 100, min: 1 });
      const box2 = el('label', { className: 'fbox kbnum' }, el('span', { className: 'fl', textContent: 'Max size (KB)' }), num); box2.hidden = !chk.checked;
      const upd = () => { box2.hidden = !chk.checked; changed(f, chk.checked ? Math.max(1, +num.value || 100) : 0); };
      chk.onchange = upd; num.oninput = upd; input = null;
      node = el('div', { className: 'kbt' }, el('label', { className: 'chk' }, el('span', { textContent: f.label }), chk), box2);
    } else if (f.type === 'select') {
      input = el('select', {}, f.options.map(([v, l]) => el('option', { value: v, textContent: l }))); input.value = cur; input.onchange = () => changed(f, input.value); node = fbox(f, input);
    } else if (f.type === 'textarea') {
      input = el('textarea', { rows: 7, value: cur ?? '' }); input.oninput = () => changed(f, input.value); node = fbox({ ...f, wide: true }, input);
    } else if (f.type === 'sizeunit') {
      const num = el('input', { type: 'number', value: cur, min: 1 }), seg = el('span', { className: 'seg' });
      const mkb = u => el('button', { type: 'button', textContent: u, className: (S.o[f.unit] || 'KB') === u ? 'on' : '', onclick: () => { S.o[f.unit] = u; [...seg.children].forEach(b => b.classList.toggle('on', b.textContent === u)); changed(f, num.value); } });
      seg.append(mkb('KB'), mkb('MB')); num.oninput = () => changed(f, num.value);
      node = el('div', { className: 'sizerow' }, el('b', { textContent: f.label }), el('span', { className: 'sbox' }, num), seg); input = num;
    } else if (f.type === 'file') {
      input = el('input', { type: 'file', accept: f.accept || 'image/*' }); input.onchange = () => changed(f, input.files[0]); node = fbox(f, input);
    } else if (f.type === 'pad') {
      input = makePad(f, () => refresh()); node = fbox({ ...f, wide: true }, input);
    } else {
      input = el('input', { type: f.type, value: cur ?? '' });
      if (f.min !== undefined) input.min = f.min; if (f.max !== undefined) input.max = f.max; if (f.step) input.step = f.step;
      if (f.type === 'range') out = el('b', { textContent: cur });
      input.oninput = () => changed(f, input.value, out); node = fbox(f, input, out);
    }
    refs.push({ f, input, out, node });
    const target = f.adv ? moreBox : box;
    if (f.row) { if (rowKey !== f.row || !row || row.parentNode !== target) { row = el('div', { className: 'orow' }); target.append(row); rowKey = f.row; } row.append(node); if (f.sep) row.append(el('span', { className: 'times', textContent: f.sep })); } else { target.append(node); rowKey = null; }
  });
  $('#morebox').textContent = ''; if (moreBox.children.length) (S.tool.inline ? $('#morebox') : box).append(more);
  refresh();
}
/** Small signature drawing pad; stores a PNG data URL in S.o[f.k]. */
function makePad(f, onChange) {
  const cv = el('canvas', { width: 480, height: 160, className: 'pad' }), x = cv.getContext('2d');
  x.lineWidth = 3; x.lineCap = x.lineJoin = 'round'; x.strokeStyle = '#111';
  let down = false;
  const p = e => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) * cv.width / b.width, (e.clientY - b.top) * cv.height / b.height]; };
  cv.addEventListener('pointerdown', e => { down = true; cv.setPointerCapture(e.pointerId); x.beginPath(); x.moveTo(...p(e)); });
  cv.addEventListener('pointermove', e => { if (down) { x.lineTo(...p(e)); x.stroke(); } });
  const end = () => { if (down) { down = false; S.o[f.k] = cv.toDataURL('image/png'); onChange(); } };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  const clr = el('button', { type: 'button', className: 'ghost', textContent: 'Clear', onclick: () => { x.clearRect(0, 0, cv.width, cv.height); S.o[f.k] = ''; } });
  return el('div', { className: 'padbox' }, cv, clr);
}

/* ---------- files ---------- */
function addFiles(list) {
  const isPdf = f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
  const imgs = [...list].filter(f => (isDocSec(S.section) || (S.tool && S.tool.pdfIn)) ? (isPdf(f) || f.type.startsWith('image/') || /\.(docx|doc|odt|rtf|xlsx|xlsm|xls|csv|pptx|epub)$/i.test(f.name)) : (f.type.startsWith('image/') || /\.(heic|heif|avif|jfif)$/i.test(f.name)));
  if (!imgs.length) return PKNotify.fail('Cannot use that file', 'This tool needs ' + ((isDocSec(S.section) || (S.tool && S.tool.pdfIn)) ? 'a PDF, image or document file.' : 'an image file (JPG, PNG, WebP, HEIC...).'), { help: 'Check the file type and try again.' });
  S.files.push(...imgs);
  if (!S.ratio || S.files.length === imgs.length) createImageBitmap(S.files[0]).then(b => { S.ratio = b.width / b.height; if (S.tool && S.tool.id === 'resize' && S.o.keep && S.set) S.set('h', Math.round(+S.o.w / S.ratio)); b.close && b.close(); }).catch(() => { });
  renderFiles(); afterFiles();
  if (S.tool && S.tool.preview) drawCrop();
  updateRunState();
}
function previewFiles(start) {
  const imgs = S.files.map((f, i) => [f, i]).filter(x => x[0].type.startsWith('image/')); if (!imgs.length) return;
  let k = Math.max(0, imgs.findIndex(x => x[1] === start)); const urls = imgs.map(x => URL.createObjectURL(x[0]));
  const d = el('div', { style: 'position:fixed;inset:0;z-index:99998;background:rgba(0,0,0,.92);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:12px' });
  const im = el('img', { style: 'max-width:100%;max-height:78vh;object-fit:contain' }), cap = el('div', { style: 'color:#fff;font:600 14px system-ui;margin:10px 0' });
  const bs = 'min-height:48px;min-width:72px;border-radius:12px;border:0;font:600 15px system-ui;background:#fff;color:#222;margin:0 5px';
  const show = () => { im.src = urls[k]; cap.textContent = imgs[k][0].name + '  (' + (k + 1) + '/' + imgs.length + ')'; };
  const close = () => { d.remove(); urls.forEach(u => URL.revokeObjectURL(u)); };
  d.append(im, cap, el('div', {}, el('button', { type: 'button', style: bs, textContent: 'Previous', onclick: () => { k = (k + imgs.length - 1) % imgs.length; show(); } }), el('button', { type: 'button', style: bs, textContent: 'Next', onclick: () => { k = (k + 1) % imgs.length; show(); } }), el('button', { type: 'button', style: bs + ';background:#d9691a;color:#fff', textContent: 'Close', onclick: close })));
  d.onclick = e => { if (e.target === d) close(); }; show(); document.body.append(d);
}
function renderFiles() {
  const box = $('#files'); box.textContent = '';
  S.files.forEach((f, i) => {
    const url = URL.createObjectURL(f); S.urls.push(url);
    box.append(el('div', { className: 'chip' }, f.type.startsWith('image/') ? el('img', { src: url, alt: 'Preview ' + f.name, title: 'Tap to preview', style: 'cursor:zoom-in', onclick: e => { e.stopPropagation(); previewFiles(i); } }) : el('div', { className: 'pdfbadge', textContent: (f.name.split('.').pop() || 'file').slice(0, 4).toUpperCase() }), el('span', { textContent: f.name }), el('small', { textContent: Lib.fmtSize(f.size) }),
      el('button', { title: 'Move earlier', textContent: '‹', onclick: e => { e.stopPropagation(); if (i > 0) { [S.files[i - 1], S.files[i]] = [S.files[i], S.files[i - 1]]; renderFiles(); afterFiles(); } } }),
      el('button', { title: 'Move later', textContent: '›', onclick: e => { e.stopPropagation(); if (i < S.files.length - 1) { [S.files[i + 1], S.files[i]] = [S.files[i], S.files[i + 1]]; renderFiles(); afterFiles(); } } }),
      el('button', { title: 'Remove', textContent: '×', onclick: () => { S.files.splice(i, 1); renderFiles(); afterFiles(); updateRunState(); if (S.tool?.preview) drawCrop(); } })));
  });
  if (S.files.length > 1) box.append(el('button', { type: 'button', className: 'chip', textContent: 'Clear all', onclick: e => { e.stopPropagation(); S.files.length = 0; renderFiles(); afterFiles(); updateRunState(); if (S.tool?.preview) drawCrop(); } }));
  $('#drop-label').textContent = S.files.length ? `${S.files.length} file(s) selected. Add more, or press the button below.` : (S.tool && S.tool.dropLabel) || (isDocSec(S.section) ? 'Select Or Drag & Drop PDF Files Here' : 'Select Or Drag & Drop Images Here');
  $('#pick').textContent = (S.tool && S.tool.pickLabel) || (isDocSec(S.section) ? 'Select Files' : 'Select Images');
}
async function afterFiles() {
  const t = S.tool; if (!t || !t.dynamic) return;
  try {
    const extra = await t.dynamic(S.files);
    t.fields = t.base.concat(extra);
    renderOptions();
  } catch (e) { console.error(e); }
}
function updateRunState() { $('#run').disabled = S.busy || !S.tool || (!S.files.length && !S.tool.noFiles); }
const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2800); };

/* ---------- crop preview ---------- */
let cropImg = null, cropKey = null;
async function cropBase() {
  const f = S.files[0]; if (!f) return null;
  const key = f.name + f.size + f.lastModified;
  if (cropKey !== key) { cropImg = await loadCanvas(f); cropKey = key; }
  return cropImg;
}
function cropDefault() {
  const r = +S.o.ratio || 0, img = cropImg;
  let w = .8, h = .8;
  if (r && img) { const ir = img.width / img.height; if (r > ir) { w = .8; h = w * ir / r; } else { h = .8; w = h * r / ir; } }
  S.crop = { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
  drawCrop();
}
async function drawCrop() {
  const cv = $('#crop'), img = await cropBase();
  if (!img) { cv.width = 300; cv.height = 120; const x = cv.getContext('2d'); x.clearRect(0, 0, 300, 120); x.fillStyle = '#888'; x.fillText('Add an image to set the crop area', 40, 60); return; }
  const maxW = Math.min(700, $('#crop-wrap').clientWidth || 700), s = Math.min(maxW / img.width, 420 / img.height);
  cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
  const x = cv.getContext('2d'), r = S.crop;
  x.drawImage(img, 0, 0, cv.width, cv.height);
  x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(0, 0, cv.width, cv.height);
  const rx = r.x * cv.width, ry = r.y * cv.height, rw = r.w * cv.width, rh = r.h * cv.height;
  x.save(); x.beginPath();
  if (S.o.shape === 'circle') x.ellipse(rx + rw / 2, ry + rh / 2, rw / 2, rh / 2, 0, 0, Math.PI * 2); else x.rect(rx, ry, rw, rh);
  x.clip(); x.drawImage(img, 0, 0, cv.width, cv.height); x.restore();
  x.strokeStyle = '#fff'; x.lineWidth = 2; x.strokeRect(rx, ry, rw, rh);
  $('#crop-info').textContent = `${Math.round(r.w * img.width)} x ${Math.round(r.h * img.height)} px`;
}
(function cropEvents() {
  const cv = $('#crop'); let start = null;
  const pt = e => { const b = cv.getBoundingClientRect(); return { x: Math.min(Math.max((e.clientX - b.left) / b.width, 0), 1), y: Math.min(Math.max((e.clientY - b.top) / b.height, 0), 1) }; };
  cv.addEventListener('pointerdown', e => { if (!cropImg) return; cv.setPointerCapture(e.pointerId); start = pt(e); });
  cv.addEventListener('pointermove', e => {
    if (!start || !cropImg) return;
    const p = pt(e), ratio = +S.o.ratio || 0, ir = cropImg.width / cropImg.height;
    let dx = p.x - start.x, dy = p.y - start.y;
    if (ratio) { const sx = Math.sign(dx) || 1, sy = Math.sign(dy) || 1; let w = Math.abs(dx), h = w * ir / ratio; if (h < Math.abs(dy)) { h = Math.abs(dy); w = h * ratio / ir; } dx = sx * w; dy = sy * h; }
    let x = Math.min(start.x, start.x + dx), y = Math.min(start.y, start.y + dy), w = Math.abs(dx), h = Math.abs(dy);
    if (x < 0) { w += x; x = 0; if (ratio) h = w * ir / ratio; } if (y < 0) { h += y; y = 0; if (ratio) w = h * ratio / ir; }
    if (x + w > 1) { w = 1 - x; if (ratio) h = w * ir / ratio; } if (y + h > 1) { h = 1 - y; if (ratio) w = h * ratio / ir; }
    if (w > .01 && h > .01) { S.crop = { x, y, w, h }; drawCrop(); }
  });
  cv.addEventListener('pointerup', () => start = null);
  cv.addEventListener('pointercancel', () => start = null);
})();

/* ---------- run ---------- */
async function run() {
  if (S.busy) return;
  S.busy = true; updateRunState();
  S.results.forEach(r => r.url && URL.revokeObjectURL(r.url));
  S.results = []; renderResults();
  const t = S.tool, o = { ...S.o }, bar = $('#bar'), t0 = performance.now(); let okRun = true, errMsg = ''; const failed = [];
  await PKBusy.start(t.name, S.files.length + ' file(s). Processing on this device…');
  try {
    PKBusy.set(null, 'Getting ready…');
    await loadLibs(...libsFor(t));
    if (t.run) {
      const outs = await t.run(S.files, o, p => { bar.style.width = Math.min(99, p * 100) + '%'; PKBusy.set(Math.min(99, p * 100), 'Working…'); });
      S.results.push(...outs);
    } else if (t.multi) {
      const imgs = [];
      for (let i = 0; i < S.files.length; i++) { bar.style.width = (i / S.files.length * 60) + '%'; PKBusy.set(i / S.files.length * 60, 'Reading ' + (i + 1) + ' of ' + S.files.length + ': ' + S.files[i].name); imgs.push({ c: await loadCanvas(S.files[i]), f: S.files[i] }); await tick(); }
      PKBusy.set(65, 'Combining ' + imgs.length + ' photos…'); await tick();
      const outs = await t.multiRun(imgs, o);
      outs.forEach(x => S.results.push({ ...x, before: S.files.reduce((a, f) => a + f.size, 0) }));
    } else {
      for (let i = 0; i < S.files.length; i++) {
        const f = S.files[i]; bar.style.width = (i / S.files.length * 100) + '%'; PKBusy.set(i / S.files.length * 100, 'File ' + (i + 1) + ' of ' + S.files.length + ': ' + f.name); await tick();
        try {
          const c = await loadCanvas(f), oo = { ...o };
          if (oo.fmt === 'auto') oo.fmt = /png|webp|gif|avif/.test(f.type) ? 'png' : 'jpg';
          if (t.info) { S.results.push({ text: f.name + '\n' + await t.info(c, oo, f) }); continue; }
          if (t.raw) { const r = await t.raw(c, oo, f); S.results.push({ ...r, before: f.size }); continue; }
          const out = await t.one(c, oo, f);
          const blob = t.encode ? await t.encode(out, oo) : await encode(out, oo);
          S.results.push({ blob, name: baseName(f) + (t.suffix || '_' + t.id) + '.' + extOf(blob), before: f.size, w: out.width, h: out.height });
        } catch (e) { console.error(e); okRun = false; errMsg = e.message || String(e); failed.push(f.name + ' (' + (e.message || e) + ')'); S.results.push({ text: f.name + ': failed (' + (e.message || e) + ')' }); }
      }
    }
  } catch (e) { console.error(e); okRun = false; errMsg = e.message || String(e); PKNotify.fail('Could not finish ' + t.name, errMsg, { help: PKNotify.explain(errMsg) }); }
  if (window.PK) { PK.run(t.id, S.section, okRun, performance.now() - t0, S.files.length, S.files.reduce((a, f) => a + f.size, 0)); if (!okRun) PK.error(errMsg, t.id); }
  PKBusy.end(); bar.style.width = '100%'; setTimeout(() => bar.style.width = '0', 600);
  if (failed.length) PKNotify.fail(failed.length + ' of ' + S.files.length + ' file(s) could not be processed', failed.slice(0, 3).join('; '), { help: PKNotify.explain(failed[0]) });
  else if (okRun && S.results.length) PKNotify.ok('Done: ' + t.name, S.files.length + ' file(s) processed on this device. Nothing was uploaded.', { help: S.results.some(r => r.blob) ? 'Press Save to choose where to keep the result' + (window.Platform && Platform.saveLabel ? ' (now: ' + Platform.saveLabel() + ').' : '.') : '' , ms: 6000 });
  S.busy = false; updateRunState(); renderResults(((performance.now() - t0) / 1000).toFixed(1));
}
const tick = () => new Promise(r => setTimeout(r, 0));

function renderResults(secs) {
  const box = $('#results'); box.textContent = '';
  const files = S.results.filter(r => r.blob);
  $('#res-head').hidden = !S.results.length;
  $('#res-sum').textContent = S.results.length ? `Done${secs ? ' in ' + secs + 's' : ''}. Everything stayed on this device.` : '';
  $('#zip').hidden = files.length < 2;
  S.results.forEach(r => {
    if (r.text) { box.append(el('pre', { className: 'card txt', textContent: r.text })); return; }
    r.url = URL.createObjectURL(r.blob);
    const isImg = r.blob.type.startsWith('image/');
    box.append(el('div', { className: 'card' },
      isImg ? el('img', { src: r.url, alt: '' }) : el('div', { className: 'pdfico', textContent: (r.name.split('.').pop() || 'file').slice(0, 4).toUpperCase() }),
      el('div', { className: 'meta' }, el('b', { textContent: r.name }, r.before && r.blob.size < r.before ? el('span', { className: 'badge', textContent: '-' + Math.round((1 - r.blob.size / r.before) * 100) + '%' }) : ''),
        r.note ? el('small', { className: 'rnote', textContent: r.note }) : '', el('small', { textContent: `${r.w ? r.w + ' x ' + r.h + ' px · ' : ''}${r.before ? Lib.fmtSize(r.before) + ' → ' : ''}${Lib.fmtSize(r.blob.size)}` })),
      el('div', { className: 'acts' },
        el('button', { className: 'ghost', type: 'button', textContent: 'Preview', onclick: () => window.PKUI && PKUI.preview(r) }),
        el('button', { className: 'btn', type: 'button', textContent: window.Platform && Platform.kind !== 'web' ? 'Save' : 'Download', onclick: e => window.PKUI && PKUI.save(r, e.currentTarget) }))));
    r.card = box.lastElementChild;
  });
}
async function downloadZip() {
  const items = S.results.filter(r => r.blob), seen = {};
  items.forEach(i => { const n = i.name; seen[n] = (seen[n] || 0) + 1; if (seen[n] > 1) i.zipName = n.replace(/(\.[^.]+)$/, `_${seen[n]}$1`); });
  const z = await Lib.makeZip(items.map(i => ({ name: i.zipName || i.name, blob: i.blob })));
  const r = await Platform.save(z, 'sutrapix_results.zip', { tool: S.tool && S.tool.id }); if (r.ok) PKNotify.ok('Saved sutrapix_results.zip', 'All results in one file', { where: r.where }); else if (!r.canceled) PKNotify.fail('Could not save the zip', r.error || '', { help: PKNotify.explain(r.error, 'save') });
}

/* ---------- boot ---------- */
addEventListener('DOMContentLoaded', () => {
  TOOLS.forEach(t => { t.section = t.section || 'img'; });
  document.querySelectorAll('.tab').forEach(b => b.onclick = () => setSection(b.dataset.sec));
  $('#search').oninput = () => { buildSidebar(); if (!$('#catalog').hidden) renderCatalog(); };
  $('#back').onclick = showCatalog;
  /* phones have no sidebar: a search box on the page itself, and a way back to the top of long lists */
  $('#catsearch').oninput = e => { $('#search').value = e.target.value; $('#search').dispatchEvent(new Event('input')); };
  { const up = $('#totop'); let tick = 0; addEventListener('scroll', () => { if (tick) return; tick = requestAnimationFrame(() => { tick = 0; up.hidden = scrollY < 700; }); }, { passive: true }); up.onclick = () => scrollTo({ top: 0, behavior: 'smooth' }); }
  window.pkGo = sec => { const ok = ['img', 'pdf', 'more', 'suite', 'studio', 'bgs', 'bio'].includes(sec); if (ok) setSection(sec); return ok; };
  /* settings mirror for the native Android shell: it reads and writes the same switches as the web Settings dialog */
  window.pkGetSettings = () => { const g = k => { try { return localStorage.getItem(k); } catch (e) { return null; } }; let save = 'folder'; try { save = JSON.parse(g('pk-settings') || '{}').saveMode || 'folder'; } catch (e) { }
    return JSON.stringify({ mode: window.PKMode ? PKMode.get() : 'auto', theme: g('pk-theme') || 'auto', save, stats: window.PK && PK.statsOn ? PK.statsOn() : true, user: (window.PKAccount && PKAccount.user() && (PKAccount.user().name || PKAccount.user().email)) || '', online: navigator.onLine !== false }); };
  window.pkApplySettings = s => { try { if (s.mode && window.PKMode) PKMode.set(s.mode);
    if (s.theme) { if (s.theme === 'auto') { try { localStorage.removeItem('pk-theme'); } catch (e) { } delete document.documentElement.dataset.theme; } else { document.documentElement.dataset.theme = s.theme; try { localStorage.setItem('pk-theme', s.theme); } catch (e) { } } }
    if (s.save && window.Platform) Platform.settings.set({ saveMode: s.save }); if (typeof s.stats === 'boolean' && window.PK && PK.setConsent) PK.setConsent(s.stats); } catch (e) { } return window.pkGetSettings(); };
  window.pkSide = () => $('#sidebar').classList.toggle('open');
  /* one menu for the native shell: the tools (or Biodata categories) of the current section, so the phone shows a single side menu */
  window.pkMenu = () => { const sec = S.section;
    if (sec === 'bio' && window.pkBioCats) return JSON.stringify({ section: sec, kind: 'bio', groups: JSON.parse(window.pkBioCats()) });
    const list = TOOLS.filter(t => t.section === sec || (t.section === 'both' && (sec === 'img' || sec === 'pdf'))), groups = [];
    [...new Set(list.map(t => t.group))].forEach(g => groups.push({ title: g, items: list.filter(t => t.group === g).map(t => ({ id: t.id, label: t.name, count: -1, on: S.tool === t })) }));
    return JSON.stringify({ section: sec, kind: 'tools', groups }); };
  window.pkMenuPick = (kind, id) => { if (kind === 'bio') return window.pkBioPick(+id); if (id === '') { showCatalog(); return true; } if (!TOOLS.find(t => t.id === id)) return false; selectTool(id); window.scrollTo(0, 0); return true; };
  idle(() => loadLibs('pdflib', 'pdfjs', 'jszip').then(() => idle(() => loadLibs('xlsx', 'mammoth', 'tesseract'))).catch(() => { }));
  buildSidebar(); showCatalog();
  let dip; addEventListener('beforeinstallprompt', e => { e.preventDefault(); dip = e; $('#install').hidden = false; });
  $('#install').onclick = async () => { if (!dip) return; dip.prompt(); await dip.userChoice; dip = null; $('#install').hidden = true; };
  addEventListener('appinstalled', () => { $('#install').hidden = true; });
  const th = $('#theme'), dark = () => document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme:dark)').matches);
  th.onclick = () => { const v = dark() ? 'light' : 'dark'; document.documentElement.dataset.theme = v; try { localStorage.setItem('pk-theme', v); } catch (e) { } };
  addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#sidebar').classList.add('open'); $('#search').focus(); $('#search').select(); } });
});
$('#run').onclick = run;
$('#zip').onclick = downloadZip;
$('#clear').onclick = () => { S.files = []; renderFiles(); updateRunState(); S.results = []; renderResults(); if (S.tool?.preview) drawCrop(); };
$('#menu').onclick = () => { const s = $('#sidebar'); s.classList.toggle('open'); if (s.classList.contains('open')) s.scrollTop = 0; };
const picker = $('#picker');
picker.onchange = () => { addFiles(picker.files); picker.value = ''; };
$('#drop').addEventListener('click', e => { if (e.target.closest('.chip, #paste, #cam, #cam2')) return; picker.click(); });
$('#cam2').onclick = async e => { e.stopPropagation(); const fs = await PKCamera.open({ multi: true, guide: true, title: 'Take several photos' }); if (fs && fs.length) { addFiles(fs); PKNotify.ok(fs.length + ' photo(s) added', 'Choose your options and press the button below.', { ms: 4000 }); } };
$('#cam').onclick = async e => { e.stopPropagation(); const f = await PKCamera.open({ guide: S.tool && /passport|exam|profile|photo|id/i.test(S.tool.id + S.tool.name) }); if (f) { addFiles([f]); PKNotify.ok('Photo added', 'Now choose your options and press the button below.', { ms: 4000 }); } };
$('#paste').onclick = async () => {
  try { const out = []; for (const it of await navigator.clipboard.read()) for (const t of it.types) if (t.startsWith('image/')) out.push(new File([await it.getType(t)], 'pasted-' + Date.now() + '.' + t.split('/')[1], { type: t })); if (out.length) addFiles(out); else toast('No image found on the clipboard'); } catch (e) { toast('Press Ctrl+V (or long-press, Paste) to paste an image'); }
};
['dragenter', 'dragover'].forEach(n => $('#drop').addEventListener(n, e => { e.preventDefault(); $('#drop').classList.add('over'); }));
['dragleave', 'drop'].forEach(n => $('#drop').addEventListener(n, e => { e.preventDefault(); $('#drop').classList.remove('over'); }));
$('#drop').addEventListener('drop', e => addFiles(e.dataTransfer.files));
window.addEventListener('paste', e => { const fs = [...(e.clipboardData?.files || [])]; if (fs.length) addFiles(fs); });
window.addEventListener('resize', () => S.tool?.preview && drawCrop());
if (!window.PKNative && 'serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => { });
