'use strict';
/* Sutrapix core helpers: pure functions, no DOM needed (testable in Node). */
const Lib = (() => {
  const crcT = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  const crc32 = d => {
    let c = ~0;
    for (let i = 0; i < d.length; i++) c = crcT[(c ^ d[i]) & 255] ^ (c >>> 8);
    return ~c >>> 0;
  };

  /** Store-only ZIP. items: [{name, blob}] */
  async function makeZip(items) {
    const enc = new TextEncoder(), parts = [], cen = [];
    let off = 0;
    for (const it of items) {
      const nm = enc.encode(it.name);
      const d = new Uint8Array(await it.blob.arrayBuffer());
      const crc = crc32(d);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
      lh.setUint16(12, 0x21, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, d.length, true); lh.setUint32(22, d.length, true);
      lh.setUint16(26, nm.length, true);
      parts.push(lh.buffer, nm, d);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true);
      ch.setUint16(8, 0x0800, true); ch.setUint16(14, 0x21, true); ch.setUint32(16, crc, true);
      ch.setUint32(20, d.length, true); ch.setUint32(24, d.length, true);
      ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
      cen.push(ch.buffer, nm);
      off += 30 + nm.length + d.length;
    }
    let cs = 0;
    for (const p of cen) cs += p.byteLength;
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, items.length, true);
    e.setUint16(10, items.length, true); e.setUint32(12, cs, true); e.setUint32(16, off, true);
    return new Blob([...parts, ...cen, e.buffer], { type: 'application/zip' });
  }

  /** PDF from JPEG pages. pages: [{jpeg:Uint8Array,w,h,pw,ph,x,y,dw,dh}] (points) */
  function buildPdf(pages) {
    const enc = new TextEncoder(), chunks = [], offs = [];
    let len = 0;
    const push = d => { const u = typeof d === 'string' ? enc.encode(d) : d; chunks.push(u); len += u.length; };
    const obj = (n, fn) => { offs[n] = len; push(`${n} 0 obj\n`); fn(); push('\nendobj\n'); };
    const f = v => v.toFixed(2);
    push('%PDF-1.4\n');
    obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
    obj(2, () => push(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + 3 * i} 0 R`).join(' ')}] >>`));
    pages.forEach((p, i) => {
      const n = 3 + 3 * i;
      obj(n, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(p.pw)} ${f(p.ph)}] /Resources << /XObject << /Im0 ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`));
      const cs = `q ${f(p.dw)} 0 0 ${f(p.dh)} ${f(p.x)} ${f(p.y)} cm /Im0 Do Q`;
      obj(n + 1, () => push(`<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`));
      obj(n + 2, () => {
        push(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
        push(p.jpeg);
        push('\nendstream');
      });
    });
    const total = 3 + 3 * pages.length, xr = len;
    let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
    for (let n = 1; n < total; n++) x += String(offs[n]).padStart(10, '0') + ' 00000 n \n';
    push(x + `trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xr}\n%%EOF`);
    return new Blob(chunks, { type: 'application/pdf' });
  }

  /** Write DPI into a JPEG's JFIF header (returns Uint8Array). */
  function jpegSetDpi(arr, dpi) {
    dpi = Math.max(1, Math.min(65535, Math.round(dpi)));
    if (arr[0] !== 0xFF || arr[1] !== 0xD8) return arr;
    const hi = dpi >> 8, lo = dpi & 255;
    if (arr[2] === 0xFF && arr[3] === 0xE0 && arr[6] === 0x4A && arr[7] === 0x46) {
      arr[13] = 1; arr[14] = hi; arr[15] = lo; arr[16] = hi; arr[17] = lo;
      return arr;
    }
    const app0 = [0xFF, 0xE0, 0, 16, 0x4A, 0x46, 0x49, 0x46, 0, 1, 1, 1, hi, lo, hi, lo, 0, 0];
    const out = new Uint8Array(arr.length + app0.length);
    out.set(arr.subarray(0, 2), 0);
    out.set(app0, 2);
    out.set(arr.subarray(2), 2 + app0.length);
    return out;
  }

  /** Read DPI from a JPEG's JFIF header, or null. */
  function jpegGetDpi(arr) {
    if (arr[0] === 0xFF && arr[1] === 0xD8 && arr[2] === 0xFF && arr[3] === 0xE0 && arr[6] === 0x4A) {
      const u = arr[13], x = (arr[14] << 8) | arr[15];
      if (u === 1 && x > 1) return x;
      if (u === 2 && x > 1) return Math.round(x * 2.54);
    }
    return null;
  }

  const UNIT_TO_INCH = { px: null, in: 1, cm: 1 / 2.54, mm: 1 / 25.4 };
  /** Convert a length to pixels. */
  function toPx(v, unit, dpi) {
    return unit === 'px' ? v : v * UNIT_TO_INCH[unit] * dpi;
  }

  const fmtSize = b => b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(1) + ' KB' : (b / 1048576).toFixed(2) + ' MB';

  /* Fit an encode under `target` bytes while keeping it looking good: shrink the picture only as far as needed to stay at a good JPEG
     quality (qGood), then spend any spare room on quality. make(scale, q) -> Promise<Blob>. Returns { blob, scale, q, fit }. */
  async function fitEncode(make, target, o = {}) {
    const smax = o.smax || 1, smin = o.smin || .08, qGood = o.qGood || .78, qHi = o.qHi || .95, qLo = o.qLo || .12;
    const tryIt = async (s, q) => { const b = await make(s, q); return { b, ok: b.size <= target }; };
    const raiseQ = async (s, base) => {   // best quality that fits at this scale
      let lo = base.q, hi = qHi, best = base;
      for (let i = 0; i < 5 && hi - lo > .01; i++) { const mid = (lo + hi) / 2, r = await tryIt(s, mid); if (r.ok) { best = { b: r.b, q: mid }; lo = mid; } else hi = mid; }
      return { blob: best.b, scale: s, q: best.q, fit: true };
    };
    let r = await tryIt(smax, qGood);
    if (r.ok) return raiseQ(smax, { b: r.b, q: qGood });
    let lo = smin, hi = smax, found = null;   // largest scale that fits at a good quality
    for (let i = 0; i < 7 && hi - lo > .02; i++) { const mid = (lo + hi) / 2; r = await tryIt(mid, qGood); if (r.ok) { found = { s: mid, b: r.b }; lo = mid; } else hi = mid; }
    if (found) return raiseQ(found.s, { b: found.b, q: qGood });
    // even the smallest scale is too big at good quality: lower the quality at that scale as a last resort
    let l = qLo, h = qGood, best = null;
    for (let i = 0; i < 6; i++) { const mid = (l + h) / 2; r = await tryIt(smin, mid); if (r.ok) { best = { b: r.b, q: mid }; l = mid; } else h = mid; }
    if (best) return { blob: best.b, scale: smin, q: best.q, fit: true };
    const last = await make(smin, qLo); return { blob: last, scale: smin, q: qLo, fit: last.size <= target };
  }

  return { makeZip, buildPdf, jpegSetDpi, jpegGetDpi, toPx, fmtSize, crc32, fitEncode };
})();
if (typeof module !== 'undefined') module.exports = Lib;
