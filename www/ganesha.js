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

  function figure(x, C) {
    x.lineJoin = 'round'; x.lineCap = 'round';
    /* halo */
    shape(x, g => g.arc(200, 150, 132, 0, 7), C, 4, C.light);
    x.save(); x.setLineDash([1, 9]); line(x, g => g.arc(200, 150, 118, 0, 7), C, 3); x.restore();
    for (let i = 0; i < 28; i++) { const a = i / 28 * 6.2832, r1 = 142, r2 = i % 2 ? 150 : 158; line(x, g => { g.moveTo(200 + Math.cos(a) * r1, 150 + Math.sin(a) * r1); g.lineTo(200 + Math.cos(a) * r2, 150 + Math.sin(a) * r2); }, C, 2.5); }
    /* ears */
    both(x, g => { shape(g, q => { q.moveTo(150, 100); q.bezierCurveTo(105, 42, 28, 62, 26, 132); q.bezierCurveTo(24, 196, 92, 222, 152, 176); q.closePath(); }, C, 3); line(g, q => { q.moveTo(142, 114); q.bezierCurveTo(100, 72, 52, 88, 50, 132); q.bezierCurveTo(48, 176, 96, 196, 144, 166); }, C, 2); });
    /* legs and seat */
    shape(x, g => g.ellipse(200, 432, 152, 44, 0, 0, 7), C, 3);
    /* torso with the big belly */
    shape(x, g => { g.moveTo(132, 196); g.bezierCurveTo(66, 232, 54, 334, 84, 402); g.bezierCurveTo(128, 456, 272, 456, 316, 402); g.bezierCurveTo(346, 334, 334, 232, 268, 196); g.closePath(); }, C, 3);
    line(x, g => { g.moveTo(88, 318); g.quadraticCurveTo(200, 350, 312, 318); }, C, 7);
    for (let i = 0; i < 9; i++) { const t = (i + 1) / 10, X = 88 + 224 * t, Y = (1 - t) * (1 - t) * 318 + 2 * t * (1 - t) * 334 + t * t * 318; dot(x, X, Y + 10, 3, C.line); }
    line(x, g => { g.moveTo(150, 204); g.quadraticCurveTo(190, 300, 266, 340); }, C, 3);
    dot(x, 200, 372, 5, C.line);
    line(x, g => { g.moveTo(146, 192); g.quadraticCurveTo(200, 268, 254, 192); }, C, 3);
    for (let i = 1; i < 8; i++) { const t = i / 8, X = 146 + 108 * t, Y = (1 - t) * (1 - t) * 192 + 2 * t * (1 - t) * 268 + t * t * 192; dot(x, X, Y, 4.5, C.line); }
    dot(x, 200, 230, 9, C.fill); line(x, g => g.arc(200, 230, 9, 0, 7), C, 3);
    /* feet */
    both(x, g => { shape(g, q => q.ellipse(142, 462, 40, 22, -.18, 0, 7), C, 3); line(g, q => { q.moveTo(126, 462); q.quadraticCurveTo(142, 450, 158, 462); q.quadraticCurveTo(142, 472, 126, 462); }, C, 2); });
    /* upper arms */
    both(x, g => { tube(g, [[262, 214], [316, 206], [336, 164]], 26, C); shape(g, q => q.arc(338, 150, 17, 0, 7), C, 3); });
    line(x, g => { g.moveTo(338, 104); g.lineTo(338, 200); }, C, 5); line(x, g => { g.arc(326, 106, 12, 3.14, 5.6); }, C, 5);   /* goad */
    shape(x, g => g.arc(62, 106, 20, 0, 7), C, 5, 'rgba(0,0,0,0)'); shape(x, g => g.arc(62, 106, 11, 0, 7), C, 2.5, 'rgba(0,0,0,0)'); line(x, g => { g.moveTo(62, 126); g.lineTo(62, 140); }, C, 4);   /* noose */
    /* lower arms */
    g_low(x, C);
    /* head */
    shape(x, g => g.ellipse(200, 128, 64, 58, 0, 0, 7), C, 3);
    /* crown */
    shape(x, g => { g.moveTo(152, 98); g.lineTo(160, 64); g.lineTo(182, 56); g.lineTo(200, 22); g.lineTo(218, 56); g.lineTo(240, 64); g.lineTo(248, 98); g.quadraticCurveTo(200, 84, 152, 98); g.closePath(); }, C, 3, C.light);
    dot(x, 200, 62, 8, C.line); dot(x, 200, 62, 4, C.light); dot(x, 200, 20, 6, C.line);
    both(x, g => { dot(g, 168, 82, 4, C.line); dot(g, 180, 72, 3, C.line); });
    /* tilak, eyes, brows */
    line(x, g => { g.moveTo(182, 96); g.quadraticCurveTo(200, 122, 218, 96); }, C, 3); line(x, g => { g.moveTo(200, 88); g.lineTo(200, 116); }, C, 3);
    both(x, g => { shape(g, q => { q.moveTo(160, 128); q.quadraticCurveTo(176, 114, 192, 128); q.quadraticCurveTo(176, 138, 160, 128); }, C, 2.5, '#ffffff'); dot(g, 176, 127, 4.5, C.line); line(g, q => { q.moveTo(156, 114); q.quadraticCurveTo(176, 100, 196, 114); }, C, 3); });
    /* trunk and tusks */
    tube(x, [[200, 142], [200, 210], [198, 262], [170, 296], [130, 290], [120, 258]], 34, C);
    for (let i = 0; i < 5; i++) { const y = 168 + i * 18; line(x, g => { g.moveTo(186, y); g.quadraticCurveTo(200, y + 7, 214, y); }, C, 2); }
    tube(x, [[230, 170], [264, 192], [276, 232]], 11, C, '#ffffff'); tube(x, [[170, 170], [158, 190]], 11, C, '#ffffff');
    lotusBase(x, C); mouse(x, C);
  }
  function g_low(x, C) {
    /* blessing hand (right) */
    tube(x, [[284, 300], [326, 326], [336, 372]], 26, C); shape(x, g => g.ellipse(338, 388, 22, 28, 0, 0, 7), C, 3);
    for (const dx of [-12, -4, 4, 12]) line(x, g => { g.moveTo(338 + dx, 364); g.lineTo(338 + dx * 1.1, 372); }, C, 2.5);
    shape(x, g => g.arc(338, 394, 9, 0, 7), C, 2.5, C.light);
    /* bowl of modak (left) */
    tube(x, [[116, 300], [74, 326], [64, 372]], 26, C); shape(x, g => g.arc(62, 384, 17, 0, 7), C, 3);
    shape(x, g => { g.moveTo(24, 400); g.quadraticCurveTo(62, 452, 100, 400); g.closePath(); }, C, 3, C.light);
    for (const dx of [-20, 0, 20]) shape(x, g => { g.moveTo(62 + dx - 10, 402); g.quadraticCurveTo(62 + dx - 8, 380, 62 + dx, 372); g.quadraticCurveTo(62 + dx + 8, 380, 62 + dx + 10, 402); g.closePath(); }, C, 2.5, C.fill);
  }
  function lotusBase(x, C) {
    for (const i of [0, 6, 1, 5, 2, 4, 3]) { const cx = 76 + i * 41; shape(x, g => { g.moveTo(cx - 24, 508); g.quadraticCurveTo(cx - 24, 476, cx, 462); g.quadraticCurveTo(cx + 24, 476, cx + 24, 508); g.closePath(); }, C, 3, i === 3 ? C.light : C.fill); }
    line(x, g => { g.moveTo(30, 510); g.lineTo(330, 510); }, C, 4);
  }
  function mouse(x, C) {
    line(x, g => { g.moveTo(364, 478); g.quadraticCurveTo(392, 470, 384, 440); }, C, 3);
    shape(x, g => g.ellipse(344, 482, 28, 18, 0, 0, 7), C, 3); shape(x, g => g.ellipse(316, 474, 15, 12, -.2, 0, 7), C, 3);
    shape(x, g => g.arc(322, 458, 7, 0, 7), C, 2.5, C.light); dot(x, 303, 476, 3, C.line); dot(x, 312, 470, 2.4, C.line);
    shape(x, g => { g.moveTo(296, 490); g.quadraticCurveTo(300, 470, 306, 484); g.closePath(); }, C, 2, C.fill);
  }

  /** A canvas holding the figure, tall `px` pixels. line / fill / light are colours. Cached. */
  function sprite(px, line, fill, light) {
    px = Math.max(40, Math.round(px)); const key = px + line + fill + light; if (cache.has(key)) return cache.get(key);
    const k = px / H, c = document.createElement('canvas'); c.width = Math.ceil(W * k); c.height = px; const x = c.getContext('2d'); x.scale(k, k); figure(x, { line, fill, light });
    if (cache.size > 12) cache.delete(cache.keys().next().value); cache.set(key, c); return c;
  }
  /** Draw the figure centred at (cx, cy) with height h and overall opacity a. */
  function draw(x, cx, cy, h, col, a) {
    const c = sprite(h * (x.canvas.width > 2000 ? 1 : 1), col, mix(col, '#ffffff', .8), mix(col, '#ffffff', .91)), w = c.width * h / c.height;
    x.save(); x.globalAlpha = a; x.drawImage(c, cx - w / 2, cy - h / 2, w, h); x.restore();
  }
  /** Repeating pattern over the rectangle, with small Om marks in between. */
  function tile(x, w, h, col, a, size = 150) {
    const c = sprite(size * 1.6, col, mix(col, '#ffffff', .8), mix(col, '#ffffff', .91)), cw = c.width * size / c.height, gx = size * 1.35, gy = size * 1.28;
    x.save(); x.globalAlpha = a;
    for (let r = 0, y = -size * .2; y < h + size; r++, y += gy) for (let X = (r % 2 ? -gx / 2 : 0) + 10; X < w + gx; X += gx) x.drawImage(c, X, y, cw, size);
    x.fillStyle = col; x.font = `${size * .26}px Karma, serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (let r = 0, y = gy * .5 - size * .2; y < h + size; r++, y += gy) for (let X = (r % 2 ? 0 : gx / 2) + 10; X < w + gx; X += gx) x.fillText('ॐ', X, y + size * .5);
    x.restore();
  }
  window.GANESHA = { draw, tile, sprite, ratio: W / H };
})();
