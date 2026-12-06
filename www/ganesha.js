'use strict';
/* Lord Ganesha pictures for the matrimonial biodata. The pictures are supplied by the app owner (files in img/ganesha),
   grouped by kind. They are blended with "multiply", so a white picture background simply disappears into the paper colour. */
(function () {
  const PICS = [
    ['g-red-crown', 'Colour paintings', 'Red and gold crown'], ['g-leaf', 'Colour paintings', 'Ganesha on a green leaf'], ['g-lotus-orange', 'Colour paintings', 'Orange lotus Ganesha'],
    ['g-gold-big', 'Gold', 'Gold brush Ganesha'], ['g-gold-face', 'Gold', 'Gold line face'],
    ['g-line-lotus', 'Line art', 'Black line on lotus'], ['g-orange-line', 'Line art', 'Orange line turban'], ['g-soft-grey', 'Line art', 'Soft grey watermark'],
    ['g-sloka-banner', 'Posters', 'Yellow banner with sloka'], ['g-marigold', 'Posters', 'Marigold garland sketch']
  ].map(([id, cat, name]) => ({ id, cat, name }));
  const CATS = [...new Set(PICS.map(p => p.cat))], cache = {};
  const load = id => cache[id] || (cache[id] = new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { delete cache[id]; bad(new Error('Missing picture ' + id)); }; i.src = new URL('img/ganesha/' + id + '.jpg', document.baseURI).href; }));
  /** which picture a template uses when the user has not chosen one: the colour theme and layout pick different ones */
  const pickFor = (st, tpl) => st.ganPic && st.ganPic !== 'auto' ? st.ganPic : PICS[(tpl.T * 3 + tpl.L) % PICS.length].id;
  /** one big picture, centred, as large as fits (maxW x maxH) */
  function draw(x, img, cx, cy, maxW, maxH, a) {
    const s = Math.min(maxW / img.width, maxH / img.height), w = img.width * s, h = img.height * s;
    x.save(); x.globalCompositeOperation = 'multiply'; x.globalAlpha = a; x.imageSmoothingQuality = 'high'; x.drawImage(img, cx - w / 2, cy - h / 2, w, h); x.restore();
  }
  /** the picture repeated over the page, staggered, with small Om marks between */
  function tile(x, img, w, h, a, size, col) {
    const s = size / Math.max(img.width, img.height), cw = img.width * s, ch = img.height * s, gx = cw * 1.5, gy = ch * 1.35;
    x.save(); x.globalCompositeOperation = 'multiply'; x.globalAlpha = a; x.imageSmoothingQuality = 'high';
    for (let r = 0, y = 10; y < h + ch; r++, y += gy) for (let X = (r % 2 ? -gx / 2 : 0) + 10; X < w + gx; X += gx) x.drawImage(img, X, y, cw, ch);
    x.restore(); x.save(); x.globalAlpha = a * 1.3; x.fillStyle = col; x.font = `${size * .22}px Karma, serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (let r = 0, y = 10 + gy / 2; y < h + ch; r++, y += gy) for (let X = (r % 2 ? 0 : gx / 2) + 10 + cw / 2; X < w + gx; X += gx) x.fillText('ॐ', X, y);
    x.restore();
  }
  window.GANESHA = { PICS, CATS, load, pickFor, draw, tile };
})();
