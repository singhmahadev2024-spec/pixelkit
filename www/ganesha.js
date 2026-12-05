'use strict';
/* Original line-art of Lord Ganesha, drawn with code (no image files), used as a whole-page watermark, a repeating
   pattern and a crest on the matrimonial biodata templates. Colours follow the template theme. */
(function () {
  const W = 400, H = 520, cache = new Map();
  const mix = (a, b, t) => { const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); const u = p(a), v = p(b); return '#' + u.map((n, i) => Math.round(n + (v[i] - n) * t).toString(16).padStart(2, '0')).join(''); };
  const path = (x, pts) => { x.beginPath(); x.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length - 1; i++) x.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2); const l = pts[pts.length - 1]; x.lineTo(l[0], l[1]); };
  const tube = (x, pts, w, C, fill) => { path(x, pts); x.lineWidth = w + 6; x.strokeStyle = C.line; x.stroke(); path(x, pts); x.lineWidth = w; x.strokeStyle = fill || C.fill; x.stroke(); };
  const shape = (x, fn, C, lw = 3, fill) => { x.beginPath(); fn(x); x.fillStyle = fill || C.fill; x.fill(); x.lineWidth = lw; x.strokeStyle = C.line; x.stroke(); };
  const line = (x, fn, C, lw = 2.5) => { x.beginPath(); fn(x); x.lineWidth = lw; x.strokeStyle = C.line; x.stroke(); };
  const dot = (x, X, Y, r, col) => { x.beginPath(); x.arc(X, Y, r, 0, 7); x.fillStyle = col; x.fill(); };
  const both = (x, fn) => { fn(x); x.save(); x.translate(W, 0); x.scale(-1, 1); fn(x); x.restore(); };

  const petal = (x, cx, cy, a, r0, r1, w, C, fill) => { x.save(); x.translate(cx, cy); x.rotate(a); shape(x, g => { g.moveTo(r0, 0); g.bezierCurveTo(r0 + (r1 - r0) * .3, -w, r0 + (r1 - r0) * .8, -w * .8, r1, 0); g.bezierCurveTo(r0 + (r1 - r0) * .8, w * .8, r0 + (r1 - r0) * .3, w, r0, 0); }, C, 2.2, fill); x.restore(); };
  const band = (x, X, Y, a, C, len = 17) => { x.save(); x.translate(X, Y); x.rotate(a); shape(x, g => g.rect(-5, -len, 10, len * 2), C, 2, C.gold || C.light); dot(x, 0, 0, 3.2, C.line); x.restore(); };
  const gem = (x, X, Y, r, C) => { shape(x, g => { g.moveTo(X, Y - r * 1.3); g.lineTo(X + r, Y); g.lineTo(X, Y + r * 1.3); g.lineTo(X - r, Y); g.closePath(); }, C, 2, C.gold || C.light); };

  function figure(x, C) {
    x.lineJoin = 'round'; x.lineCap = 'round';
    const HX = 200, HY = 160;
    /* prabhavali: a halo of lotus petals */
    shape(x, g => g.arc(HX, HY, 112, 0, 7), C, 3, C.haloIn || C.light);
    for (let i = 0; i < 20; i++) petal(x, HX, HY, i / 20 * 6.2832, 112, 154, 18, C, C.petalA || C.light);
    for (let i = 0; i < 20; i++) petal(x, HX, HY, (i + .5) / 20 * 6.2832, 112, 134, 11, C, C.petalB || C.fill);
    shape(x, g => g.arc(HX, HY, 112, 0, 7), C, 3, C.haloIn || C.light);
    x.save(); x.setLineDash([1, 8]); line(x, g => g.arc(HX, HY, 100, 0, 7), C, 3); x.restore();
    /* ears */
    both(x, g => {
      shape(g, q => { q.moveTo(150, 128); q.bezierCurveTo(112, 62, 26, 70, 20, 146); q.bezierCurveTo(14, 214, 86, 252, 152, 202); q.closePath(); }, C, 3);
      line(g, q => { q.moveTo(144, 138); q.bezierCurveTo(108, 92, 50, 98, 44, 148); q.bezierCurveTo(40, 196, 92, 224, 146, 188); }, C, 1.8);
      for (const [a, b] of [[76, 112], [56, 152], [78, 196]]) line(g, q => { q.moveTo(136, 150); q.quadraticCurveTo((136 + a) / 2, (150 + b) / 2 - 8, a, b); }, C, 1.4);
    });
    /* seat, legs, dhoti */
    shape(x, g => g.ellipse(200, 440, 160, 42, 0, 0, 7), C, 3, C.dhoti || C.fill);
    for (const k of [0, 1, 2]) line(x, g => { g.moveTo(70 + k * 14, 428 + k * 8); g.quadraticCurveTo(140, 462 + k * 6, 200, 448 + k * 5); g.quadraticCurveTo(260, 462 + k * 6, 330 - k * 14, 428 + k * 8); }, C, 1.6);
    /* torso and belly */
    shape(x, g => { g.moveTo(136, 214); g.bezierCurveTo(66, 244, 54, 340, 80, 404); g.bezierCurveTo(126, 466, 274, 466, 320, 404); g.bezierCurveTo(346, 340, 334, 244, 264, 214); g.closePath(); }, C, 3);
    line(x, g => { g.moveTo(94, 336); g.quadraticCurveTo(200, 372, 306, 336); }, C, 10); line(x, g => { g.moveTo(94, 336); g.quadraticCurveTo(200, 372, 306, 336); }, { line: C.fill }, 6);
    for (let i = 1; i < 12; i++) { const t = i / 12, X = 94 + 212 * t, Y = (1 - t) * (1 - t) * 336 + 2 * t * (1 - t) * 354 + t * t * 336; dot(x, X, Y, 2, C.line); }
    shape(x, g => g.arc(310, 334, 11, 0, 7), C, 2.5, C.fill); dot(x, 314, 331, 2.2, C.line);
    line(x, g => { g.moveTo(152, 222); g.quadraticCurveTo(190, 318, 268, 358); }, C, 3);
    dot(x, 200, 392, 5, C.line); line(x, g => g.arc(200, 392, 9, 0, 7), C, 1.6);
    /* necklaces */
    for (const [d, w] of [[96, 3], [56, 3]]) { line(x, g => { g.moveTo(138, 214); g.quadraticCurveTo(200, 214 + d * 1.6, 262, 214); }, C, w); for (let i = 1; i < 12; i++) { const t = i / 12, X = 138 + 124 * t, Y = (1 - t) * (1 - t) * 214 + 2 * t * (1 - t) * (214 + d * 1.6) + t * t * 214; dot(x, X, Y, 3.4, C.line); } }
    gem(x, 200, 292, 9, C); gem(x, 200, 258, 6, C);
    /* feet with lotus soles */
    both(x, g => { shape(g, q => q.ellipse(150, 474, 42, 22, -.12, 0, 7), C, 3); for (let k = 0; k < 5; k++) petal(g, 150, 474, -1.57 + (k - 2) * .55, 3, 18, 6, C, C.light); dot(g, 150, 474, 3, C.line); for (let k = 0; k < 4; k++) dot(g, 112 + k * 5, 462 - k * 2, 2.4, C.line); });
    /* upper arms with armlets and hands */
    both(x, g => { tube(g, [[262, 228], [318, 220], [342, 178]], 28, C); band(g, 306, 222, 1.45, C, 14); shape(g, q => q.arc(344, 164, 18, 0, 7), C, 3); for (let k = 0; k < 3; k++) line(g, q => { q.moveTo(334 + k * 9, 154); q.lineTo(334 + k * 9, 164); }, C, 1.6); });
    line(x, g => { g.moveTo(344, 98); g.lineTo(344, 214); }, C, 5);   /* goad */
    shape(x, g => { g.moveTo(344, 100); g.quadraticCurveTo(374, 92, 380, 128); g.quadraticCurveTo(360, 118, 344, 130); g.closePath(); }, C, 3, C.gold || C.light);
    gem(x, 344, 224, 5, C);
    for (const r of [22, 14]) line(x, g => g.arc(56, 118, r, 0, 7), C, 4);   /* noose */
    line(x, g => { g.moveTo(56, 140); g.lineTo(56, 150); }, C, 4);
    /* lower arms: blessing hand and sweets */
    tube(x, [[286, 310], [330, 336], [340, 384]], 28, C); band(x, 322, 332, .5, C, 14);
    shape(x, g => g.ellipse(342, 404, 24, 32, 0, 0, 7), C, 3);
    for (const dx of [-14, -5, 5, 14]) line(x, g => { g.moveTo(342 + dx, 376); g.lineTo(342 + dx * 1.15, 386); }, C, 2);
    for (let k = 0; k < 6; k++) petal(x, 342, 408, k / 6 * 6.28, 2, 11, 4, C, C.light);
    tube(x, [[114, 310], [70, 336], [60, 384]], 28, C); band(x, 78, 332, -.5, C, 14);
    shape(x, g => g.arc(60, 398, 18, 0, 7), C, 3);
    shape(x, g => g.ellipse(60, 416, 54, 13, 0, 0, 7), C, 3, C.gold || C.light);
    for (const dx of [-26, 0, 26]) shape(x, g => { g.moveTo(60 + dx - 12, 410); g.quadraticCurveTo(60 + dx - 10, 384, 60 + dx, 372); g.quadraticCurveTo(60 + dx + 10, 384, 60 + dx + 12, 410); g.closePath(); }, C, 2.2, C.sweet || C.fill);
    /* head, cheeks, crown */
    shape(x, g => { g.moveTo(140, 142); g.bezierCurveTo(136, 70, 264, 70, 260, 142); g.bezierCurveTo(264, 190, 238, 212, 200, 214); g.bezierCurveTo(162, 212, 136, 190, 140, 142); }, C, 3);
    shape(x, g => { g.moveTo(146, 116); g.lineTo(156, 78); g.lineTo(172, 66); g.lineTo(178, 44); g.lineTo(192, 36); g.lineTo(196, 16); g.lineTo(200, 4); g.lineTo(204, 16); g.lineTo(208, 36); g.lineTo(222, 44); g.lineTo(228, 66); g.lineTo(244, 78); g.lineTo(254, 116); g.quadraticCurveTo(200, 98, 146, 116); g.closePath(); }, C, 3, C.gold || C.light);
    line(x, g => { g.moveTo(160, 100); g.quadraticCurveTo(200, 88, 240, 100); }, C, 2);
    line(x, g => { g.moveTo(170, 76); g.quadraticCurveTo(200, 66, 230, 76); }, C, 2);
    line(x, g => { g.moveTo(186, 48); g.quadraticCurveTo(200, 42, 214, 48); }, C, 2);
    gem(x, 200, 80, 8, C); dot(x, 200, 80, 3, C.line);
    both(x, g => { dot(g, 172, 98, 4, C.line); dot(g, 184, 62, 3.2, C.line); dot(g, 160, 88, 3, C.line); });
    for (let k = 0; k < 5; k++) dot(x, 160 + k * 20, 108 + (k % 2 ? 1 : 0) + Math.abs(k - 2) * 1.2, 2.6, C.line);
    /* tilak, eyes, brows */
    line(x, g => { g.moveTo(186, 122); g.quadraticCurveTo(186, 142, 200, 144); g.quadraticCurveTo(214, 142, 214, 122); }, C, 3); line(x, g => { g.moveTo(200, 116); g.lineTo(200, 142); }, C, 3);
    both(x, g => { shape(g, q => { q.moveTo(154, 160); q.quadraticCurveTo(172, 144, 192, 160); q.quadraticCurveTo(172, 172, 154, 160); }, C, 2.5, '#ffffff'); dot(g, 173, 159, 5, C.line); dot(g, 175, 157, 1.6, '#fff'); line(g, q => { q.moveTo(150, 146); q.quadraticCurveTo(172, 128, 196, 144); }, C, 3.4); line(g, q => { q.moveTo(154, 160); q.quadraticCurveTo(172, 142, 192, 160); }, C, 2.5); });
    /* trunk, ridges, tusks */
    tube(x, [[200, 176], [200, 240], [198, 296], [168, 334], [128, 326], [116, 294]], 38, C);
    for (let i = 0; i < 7; i++) { const y = 198 + i * 14; line(x, g => { g.moveTo(184, y); g.quadraticCurveTo(200, y + 6, 216, y); }, C, 1.6); }
    shape(x, g => { g.moveTo(228, 196); g.bezierCurveTo(264, 198, 290, 226, 286, 266); g.bezierCurveTo(276, 238, 254, 220, 226, 216); g.closePath(); }, C, 2.6, '#ffffff');
    shape(x, g => { g.moveTo(172, 196); g.bezierCurveTo(158, 200, 148, 214, 148, 230); g.bezierCurveTo(158, 222, 168, 218, 176, 216); g.closePath(); }, C, 2.6, '#ffffff');
    lotusBase(x, C); mouse(x, C);
  }
  function lotusBase(x, C) {
    for (const i of [0, 6, 1, 5, 2, 4, 3]) { const cx = 68 + i * 44; shape(x, g => { g.moveTo(cx - 26, 512); g.quadraticCurveTo(cx - 26, 482, cx, 468); g.quadraticCurveTo(cx + 26, 482, cx + 26, 512); g.closePath(); }, C, 2.6, i === 3 ? (C.lotusMid || C.light) : (C.lotus || C.fill)); line(x, g => { g.moveTo(cx, 500); g.quadraticCurveTo(cx - 2, 486, cx, 478); }, C, 1.4); }
    line(x, g => { g.moveTo(24, 514); g.lineTo(344, 514); }, C, 4);
  }
  function mouse(x, C) {
    line(x, g => { g.moveTo(366, 488); g.quadraticCurveTo(396, 480, 388, 450); }, C, 3);
    shape(x, g => g.ellipse(346, 490, 28, 18, 0, 0, 7), C, 3); shape(x, g => g.ellipse(318, 482, 15, 12, -.2, 0, 7), C, 3);
    shape(x, g => g.arc(324, 466, 7, 0, 7), C, 2.5, C.light); dot(x, 305, 484, 3, C.line); dot(x, 314, 478, 2.4, C.line);
    shape(x, g => { g.moveTo(298, 498); g.quadraticCurveTo(302, 478, 308, 492); g.closePath(); }, C, 2, C.fill);
  }

  /* 'line' is one colour (a watermark); 'colour' is a full temple-painting palette */
  const COLOUR = { line: '#5a1710', fill: '#f4a53c', light: '#fff1cf', gold: '#f2c230', haloIn: '#fff3d6', petalA: '#e9503f', petalB: '#f7c948', dhoti: '#d6322e', lotus: '#f58fb0', lotusMid: '#ffd0e0', sweet: '#f7c948' };
  const paletteOf = (mode, col) => mode === 'line' ? { line: col, fill: mix(col, '#ffffff', .8), light: mix(col, '#ffffff', .91) } : COLOUR;
  /* the temple arch: pillars, a scalloped torana, marigold garlands and Om above, with the figure seated inside */
  const AW = 520, AH = 640;
  function arch(x, C) {
    x.lineJoin = 'round'; x.lineCap = 'round';
    shape(x, g => { g.moveTo(14, 640); g.lineTo(14, 260); g.bezierCurveTo(14, 20, 506, 20, 506, 260); g.lineTo(506, 640); g.closePath(); }, C, 5, '#7d1f2a');
    shape(x, g => { g.moveTo(44, 640); g.lineTo(44, 264); g.bezierCurveTo(44, 62, 476, 62, 476, 264); g.lineTo(476, 640); g.closePath(); }, C, 3, '#ffe9bf');
    for (let i = 0; i < 17; i++) { const a = Math.PI + (i + .5) / 17 * Math.PI, X = 260 + Math.cos(a) * 236, Y = 264 + Math.sin(a) * 226; dot(x, X, Y, 8, '#f2c230'); line(x, g => g.arc(X, Y, 8, 0, 7), C, 2); }
    for (const px of [14, 476]) { shape(x, g => g.rect(px, 262, 30, 378), C, 3, '#c88a2c'); for (let y = 292; y < 640; y += 46) shape(x, g => g.arc(px + 15, y, 8, 0, 7), C, 2, '#f2c230'); }
    for (let i = 0; i < 9; i++) { const X = 70 + i * 47.5; shape(x, g => { g.moveTo(X - 24, 76); g.quadraticCurveTo(X - 24, 112, X, 120); g.quadraticCurveTo(X + 24, 112, X + 24, 76); g.closePath(); }, C, 2.5, i % 2 ? '#f2c230' : '#e9503f'); }
    x.font = 'bold 64px Karma, "Noto Sans Devanagari", serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#7d1f2a'; x.fillText('ॐ', 260, 36); x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    for (const sd of [0, 1]) { x.save(); if (sd) { x.translate(AW, 0); x.scale(-1, 1); } for (let i = 0; i < 9; i++) { const t = i / 8, X = 58 + t * 128, Y = 300 + Math.sin(t * Math.PI) * 40; dot(x, X, Y, 9, i % 2 ? '#ff9f1c' : '#f2c230'); line(x, g => g.arc(X, Y, 9, 0, 7), C, 1.6); } x.restore(); }
    const f = .98; x.save(); x.translate((AW - W * f) / 2, 118); x.scale(f, f); figure(x, C); x.restore();
  }
  /** A canvas holding the picture, `px` pixels tall. mode: 'line' (one colour), 'colour' (full colour), 'arch' (full colour in a temple arch). */
  function sprite(px, mode, col) {
    px = Math.max(40, Math.round(px)); mode = mode || 'line'; col = col || '#7a1020'; const key = px + mode + col; if (cache.has(key)) return cache.get(key);
    const C = paletteOf(mode, col), arc = mode === 'arch', bw = arc ? AW : W, bh = arc ? AH + 20 : H, k = px / bh, c = document.createElement('canvas');
    c.width = Math.ceil(bw * k); c.height = px; const x = c.getContext('2d'); x.scale(k, k); x.translate(0, arc ? 4 : 0);
    if (arc) arch(x, C); else figure(x, C);
    if (cache.size > 12) cache.delete(cache.keys().next().value); cache.set(key, c); return c;
  }
  /** Draw centred at (cx, cy), height h, opacity a. */
  function draw(x, cx, cy, h, col, a, mode) { const c = sprite(h, mode, col), w = c.width * h / c.height; x.save(); x.globalAlpha = a; x.drawImage(c, cx - w / 2, cy - h / 2, w, h); x.restore(); }
  /** Repeating pattern over the rectangle, with small Om marks in between. */
  function tile(x, w, h, col, a, size = 150, mode) {
    const c = sprite(size * 1.6, mode === 'colour' ? 'colour' : 'line', col), cw = c.width * size / c.height, gx = size * 1.35, gy = size * 1.28;
    x.save(); x.globalAlpha = a;
    for (let r = 0, y = -size * .2; y < h + size; r++, y += gy) for (let X = (r % 2 ? -gx / 2 : 0) + 10; X < w + gx; X += gx) x.drawImage(c, X, y, cw, size);
    x.fillStyle = col; x.font = `${size * .26}px Karma, serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (let r = 0, y = gy * .5 - size * .2; y < h + size; r++, y += gy) for (let X = (r % 2 ? 0 : gx / 2) + 10; X < w + gx; X += gx) x.fillText('ॐ', X, y + size * .5);
    x.restore();
  }
  window.GANESHA = { draw, tile, sprite, ratio: W / H };
})();
