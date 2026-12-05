'use strict';
/* Background tools: cut a subject out (transparent PNG) and put a new background behind it.
   Everything runs on this device. Uses segMask / plainMask from quick.js for people and plain backgrounds. */

const BG_WORK = 1600;   // cut-outs are computed on a copy up to this size, then scaled to the full picture
const bgHex = h => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '#ffffff')); const n = parseInt(m ? m[1] : 'ffffff', 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const alphaOf = m => { const d = m.getContext('2d').getImageData(0, 0, m.width, m.height).data, a = new Uint8Array(m.width * m.height); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3]; return a; };
function maskFrom(a, w, h) { const m = mk(w, h), x = m.getContext('2d'), id = x.createImageData(w, h); for (let i = 0; i < a.length; i++) { id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = 255; id.data[i * 4 + 3] = a[i]; } x.putImageData(id, 0, 0); return m; }

/** Background that fades gradually (studio sweeps, shadows): grows from the edges while neighbouring pixels stay similar. */
function softBgMask(c, tol) {
  const w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data, bg = new Uint8Array(w * h), q = new Int32Array(w * h); let qs = 0, qe = 0;
  const step2 = Math.pow(Math.max(3, tol * .28), 2) * 3, far2 = Math.pow(tol * 3.2, 2) * 3, ref = [];
  for (let k = 0; k < 24; k++) { const t = k / 24, pts = [[t * w, 0], [w - 1, t * h], [(1 - t) * w, h - 1], [0, (1 - t) * h]]; pts.forEach(([x, y]) => { const i = (Math.min(h - 1, Math.round(y)) * w + Math.min(w - 1, Math.round(x))) * 4; ref.push([d[i], d[i + 1], d[i + 2]]); }); }
  const nearRef = i => { let best = 1e9; for (let k = 0; k < ref.length; k += 3) { const dr = d[i * 4] - ref[k][0], dg = d[i * 4 + 1] - ref[k][1], db = d[i * 4 + 2] - ref[k][2], v = dr * dr + dg * dg + db * db; if (v < best) best = v; } return best; };
  const seed = i => { if (!bg[i] && nearRef(i) <= far2) { bg[i] = 1; q[qe++] = i; } };
  for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); } for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
  const join = (i, from) => { if (bg[i]) return; const dr = d[i * 4] - d[from * 4], dg = d[i * 4 + 1] - d[from * 4 + 1], db = d[i * 4 + 2] - d[from * 4 + 2]; if (dr * dr + dg * dg + db * db <= step2 && nearRef(i) <= far2) { bg[i] = 1; q[qe++] = i; } };
  while (qs < qe) { const i = q[qs++], x = i % w; if (x > 0) join(i - 1, i); if (x < w - 1) join(i + 1, i); if (i >= w) join(i - w, i); if (i < w * (h - 1)) join(i + w, i); }
  const a = new Uint8Array(w * h); for (let i = 0; i < a.length; i++) a[i] = bg[i] ? 0 : 255; return maskFrom(a, w, h);
}
/** Remove one colour everywhere (white product shots, green screens). Soft edge between tol and 1.5 x tol. */
function colourKeyMask(c, hex, tol) {
  const w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data, [r, g, b] = bgHex(hex), a = new Uint8Array(w * h), lo = tol * 1.7, hi = tol * 2.6;
  for (let i = 0; i < a.length; i++) { const dr = d[i * 4] - r, dg = d[i * 4 + 1] - g, db = d[i * 4 + 2] - b, v = Math.sqrt(dr * dr + dg * dg + db * db); a[i] = v <= lo ? 0 : v >= hi ? 255 : Math.round(255 * (v - lo) / (hi - lo)); }
  return maskFrom(a, w, h);
}
/** Drop small leftover islands (specks) so only the main subject stays. */
function despeckle(a, w, h, keep = .04) {
  const lab = new Int32Array(w * h), sizes = [0], st = new Int32Array(w * h); let n = 0;
  for (let s = 0; s < a.length; s++) {
    if (a[s] < 128 || lab[s]) continue; n++; let sp = 0, cnt = 0; st[sp++] = s; lab[s] = n;
    while (sp) { const i = st[--sp]; cnt++; const x = i % w; const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i >= w ? i - w : -1, i < w * (h - 1) ? i + w : -1]; for (const j of nb) if (j >= 0 && !lab[j] && a[j] >= 128) { lab[j] = n; st[sp++] = j; } }
    sizes.push(cnt);
  }
  const big = Math.max(0, ...sizes), out = new Uint8Array(a);
  for (let i = 0; i < a.length; i++) if (a[i] >= 128 && sizes[lab[i]] < big * keep) out[i] = 0;
  return out;
}
/** Shrink (r < 0) or grow (r > 0) the cut-out edge by whole pixels. */
function shiftEdge(a, w, h, r) {
  r = Math.round(r); if (!r) return a; const k = Math.abs(r), grow = r > 0, t1 = new Uint8Array(a.length), t2 = new Uint8Array(a.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = grow ? 0 : 255; for (let d = -k; d <= k; d++) { const xx = x + d; if (xx < 0 || xx >= w) continue; const u = a[y * w + xx]; v = grow ? Math.max(v, u) : Math.min(v, u); } t1[y * w + x] = v; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = grow ? 0 : 255; for (let d = -k; d <= k; d++) { const yy = y + d; if (yy < 0 || yy >= h) continue; const u = t1[yy * w + x]; v = grow ? Math.max(v, u) : Math.min(v, u); } t2[y * w + x] = v; }
  return t2;
}

/** Sharpen a rough (AI) mask against the picture: only near the boundary, a pixel stays if it differs from the local background colour. */
function refineByColour(a, d, w, h, tol) {
  const B = Math.max(3, Math.round(Math.max(w, h) * .011)), dil = shiftEdge(a, w, h, B), ero = shiftEdge(a, w, h, -B), C = 24, gw = Math.ceil(w / C), gh = Math.ceil(h / C);
  const sum = new Float64Array(gw * gh * 3), cnt = new Int32Array(gw * gh); let g0 = 0, g1 = 0, g2 = 0, gn = 0;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const i = y * w + x; if (dil[i] > 8) continue; const c = ((y / C | 0) * gw + (x / C | 0)); sum[c * 3] += d[i * 4]; sum[c * 3 + 1] += d[i * 4 + 1]; sum[c * 3 + 2] += d[i * 4 + 2]; cnt[c]++; g0 += d[i * 4]; g1 += d[i * 4 + 1]; g2 += d[i * 4 + 2]; gn++; }
  if (!gn) return a; g0 /= gn; g1 /= gn; g2 /= gn;
  const bgAt = (x, y) => { const cx = x / C | 0, cy = y / C | 0; for (let r = 0; r <= 4; r++) { let n = 0, R = 0, G = 0, Bc = 0; for (let yy = Math.max(0, cy - r); yy <= Math.min(gh - 1, cy + r); yy++) for (let xx = Math.max(0, cx - r); xx <= Math.min(gw - 1, cx + r); xx++) { const c = yy * gw + xx; if (cnt[c] > 3) { R += sum[c * 3]; G += sum[c * 3 + 1]; Bc += sum[c * 3 + 2]; n += cnt[c]; } } if (n) return [R / n, G / n, Bc / n]; } return [g0, g1, g2]; };
  const lo = tol * .55, hi = tol * 1.35, out = new Uint8Array(a.length), cache = new Map();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (ero[i] > 247) { out[i] = 255; continue; } if (dil[i] < 8) { out[i] = 0; continue; }
    const key = (y / C | 0) * gw + (x / C | 0); let bg = cache.get(key); if (!bg) { bg = bgAt(x, y); cache.set(key, bg); }
    const dr = d[i * 4] - bg[0], dg = d[i * 4 + 1] - bg[1], db = d[i * 4 + 2] - bg[2], v = Math.min(1, Math.max(0, (Math.sqrt(dr * dr + dg * dg + db * db) - lo) / (hi - lo)));
    out[i] = Math.round(v * v * (3 - 2 * v) * Math.max(a[i], 40));
  }
  return out;
}

/** The subject cut-out of picture c (alpha = subject), full size. o: method, tol, pick, edge, soft, clean. */
async function cutOut(c, o) {
  const s = Math.min(1, (o.method === 'person' ? 1200 : BG_WORK) / Math.max(c.width, c.height)), wc = s < 1 ? resample(c, Math.round(c.width * s), Math.round(c.height * s)) : c, w = wc.width, h = wc.height, tol = +o.tol || 40;
  let m;
  if (o.method === 'person') m = await segMask(wc);
  else if (o.method === 'soft') m = softBgMask(wc, tol);
  else if (o.method === 'colour') m = colourKeyMask(wc, o.pick, tol);
  else m = plainMask(wc, tol);
  let a = alphaOf(m);
  if (o.method === 'person') for (let i = 0; i < a.length; i++) { let v = Math.min(1, Math.max(0, (a[i] / 255 - .38) / .26)); a[i] = Math.round(255 * v * v * (3 - 2 * v)); }   // the AI mask is small and soft: sharpen its edge after scaling up
  if (o.clean && o.method !== 'colour') a = despeckle(a, w, h);
  a = shiftEdge(a, w, h, (+o.edge || 0) * Math.max(1, Math.max(w, h) / 1200));
  let mask = maskFrom(a, w, h);
  const f = Math.max(0, +o.soft || 0) * Math.max(w, h) / 1500;
  if (f > 0) { const b = mk(w, h), bx = b.getContext('2d'); bx.filter = `blur(${f}px)`; bx.drawImage(mask, 0, 0); mask = b; }
  const full = mk(c.width, c.height), fx = full.getContext('2d'); fx.imageSmoothingQuality = 'high'; fx.drawImage(c, 0, 0);
  fx.globalCompositeOperation = 'destination-in'; fx.drawImage(mask, 0, 0, c.width, c.height);
  full.alpha = true; return full;
}

const BG_COLOURS = [['#ffffff', 'White'], ['#f8f8f8', 'Off-white'], ['#f2f2f2', 'Light grey'], ['#d9d9d9', 'Grey'], ['#9e9e9e', 'Mid grey'], ['#555555', 'Dark grey'], ['#cfe8ff', 'Light blue'], ['#9ad0ff', 'Sky blue'], ['#1f5fbf', 'Blue (passport)'], ['#2b50c8', 'Royal blue'], ['#0b2a5b', 'Navy'], ['#d11f2a', 'Red'], ['#7a1020', 'Maroon'], ['#138808', 'Green'], ['#ff9933', 'Saffron'], ['#f5ecd5', 'Cream'], ['#f7c6d9', 'Pink'], ['#ffd23f', 'Yellow'], ['#111111', 'Black'], ['custom', 'Custom colour…']];
function placeOnBackground(cut, o) {
  const w = cut.width, h = cut.height, out = mk(w, h), x = out.getContext('2d'), col = o.bgc === 'custom' ? o.custom : o.bgc, sty = o.style;
  if (sty === 'transparent') { out.alpha = true; x.drawImage(cut, 0, 0); return out; }
  if (sty === 'gradient') {
    const ang = { v: [0, 0, 0, h], h: [0, 0, w, 0], d: [0, 0, w, h], r: [w, 0, 0, h] }[o.dir] || [0, 0, 0, h], g = x.createLinearGradient(...ang);
    g.addColorStop(0, o.custom === undefined ? col : col); g.addColorStop(1, o.col2 || '#ffffff'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  } else if (sty === 'blur' && o.orig) {
    const r = Math.max(w, h) / 60; x.filter = `blur(${r}px)`; x.drawImage(o.orig, -r * 2, -r * 2, w + r * 4, h + r * 4); x.filter = 'none';
  } else { x.fillStyle = col; x.fillRect(0, 0, w, h); }
  if (o.shadow) { x.save(); x.shadowColor = 'rgba(0,0,0,.38)'; x.shadowBlur = Math.max(w, h) * .025; x.shadowOffsetY = Math.max(w, h) * .012; x.drawImage(cut, 0, 0); x.restore(); } else x.drawImage(cut, 0, 0);
  return out;
}

const BG_METHODS = [['person', 'Smart AI: people, cars, products, logos (on-device)'], ['plain', 'Plain background (one colour)'], ['soft', 'Soft or uneven background'], ['colour', 'Remove a chosen colour']];
const bgFields = () => [
  { k: 'method', label: 'What is behind the subject?', type: 'select', def: 'person', options: BG_METHODS },
  { k: 'tol', label: 'Sensitivity', type: 'range', min: 10, max: 120, def: 40 },
  { k: 'pick', label: 'Colour to remove', type: 'color', def: '#ffffff', hide: o => o.method !== 'colour' },
  { k: 'edge', label: 'Edge: shrink ← → grow', type: 'range', adv: true, min: -6, max: 6, def: -1 },
  { k: 'soft', label: 'Edge softness', type: 'range', adv: true, min: 0, max: 10, def: 1.5 },
  { k: 'clean', label: 'Remove leftover specks', type: 'checkbox', adv: true, def: true, hide: o => o.method === 'colour' }
];
const bgNote = { k: 'n', type: 'note', label: 'People: works best on portraits. Products and logos: pick "Plain background" or "Remove a chosen colour". Nothing leaves your device.' };

const BG_TOOLS = [
  {
    id: 'removebg', section: 'img', group: 'Edit', name: 'Remove background', cta: 'Remove Background',
    desc: 'Cut out the subject and save it with a transparent background (PNG or WebP).',
    fields: [bgNote, ...bgFields(), { k: 'fmt', label: 'Output:', type: 'radio', def: 'png', options: [['png', 'PNG (transparent)'], ['webp', 'WebP (transparent)']] }],
    async one(c, o) { return cutOut(c, o); },
    async encode(c, o) { return blobOf(c, o.fmt === 'webp' ? 'image/webp' : 'image/png', .95); }
  },
  {
    id: 'bgcolor', section: 'img', group: 'Edit', name: 'Change background colour', cta: 'Change Background',
    desc: 'Replace the background with a solid colour, a gradient or a soft blur. Studio-style results with an optional shadow.',
    fields: [bgNote, ...bgFields().slice(0, 3),
      { k: 'style', label: 'New background', type: 'select', def: 'solid', options: [['solid', 'Solid colour'], ['gradient', 'Gradient'], ['blur', 'Blurred original'], ['transparent', 'Transparent']] },
      { k: 'bgc', label: 'Colour', type: 'select', def: '#ffffff', options: BG_COLOURS, hide: o => o.style === 'blur' || o.style === 'transparent' },
      { k: 'custom', label: 'Custom colour', type: 'color', def: '#2a7de1', hide: o => o.bgc !== 'custom' || o.style === 'blur' || o.style === 'transparent' },
      { k: 'col2', label: 'Second colour', type: 'color', def: '#dfeaff', hide: o => o.style !== 'gradient' },
      { k: 'dir', label: 'Gradient direction', type: 'select', def: 'v', options: [['v', 'Top to bottom'], ['h', 'Left to right'], ['d', 'Diagonal'], ['r', 'Diagonal (reverse)']], hide: o => o.style !== 'gradient' },
      { k: 'shadow', label: 'Soft shadow under the subject', type: 'checkbox', def: false, hide: o => o.style === 'transparent' },
      ...bgFields().slice(3), ...outFields('jpg')],
    async one(c, o) { const cut = await cutOut(c, o), out = placeOnBackground(cut, { ...o, orig: c }); return out; }
  }
];
{ const at = TOOLS.findIndex(t => t.id === 'border'); TOOLS.splice(at < 0 ? TOOLS.length : at, 0, ...BG_TOOLS); }
