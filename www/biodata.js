'use strict';
/* Matrimonial biodata maker: 4704 templates, editable, live preview, save as PDF / PNG / JPG / JSON.
   Everything is drawn on a canvas on this device. */
(function () {
  const PW = 1240, PH = 1754, M = 70;
  const mixHex = (a, b, t) => { const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); const x = p(a), y = p(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
  /* Indian wedding palettes: [name, main colour, accent, paper] */
  const THEMES = [['Kumkum Red', '#a8111c', '#d9a521', '#fff7e8'], ['Sindoor & Gold', '#c1272d', '#e6b325', '#fffaf0'], ['Haldi Gold', '#b8740a', '#7a1f1f', '#fffbea'], ['Mehendi Green', '#3b6a1f', '#c99a2e', '#f8faee'], ['Peacock Blue', '#0b5f7a', '#d9a441', '#f1fafb'], ['Rani Pink', '#c2185b', '#d9a93f', '#fff5f8'], ['Marigold', '#d9640b', '#8b1a1a', '#fff8ee'], ['Banarasi Purple', '#5b2a86', '#d9a73a', '#faf6ff'], ['Temple Maroon', '#6d0f1a', '#d4a84b', '#fdf3e3'], ['Lotus Pink', '#c94672', '#b88a2e', '#fff7f9'], ['Kanjivaram Green', '#0f5a3c', '#d7a62e', '#fbf8ec'], ['Vermilion & Cream', '#cf3a24', '#5a2a14', '#fff6ea'], ['Pichwai Teal', '#0d6b6e', '#e3a63b', '#f4fbf9'], ['Saffron', '#e0700c', '#7a1e1e', '#fffaf2'], ['Royal Maroon', '#7a1020', '#c9a24a', '#fffaf0'], ['Navy & Gold', '#12284c', '#d4af37', '#f8f9fc'], ['Gulaal Magenta', '#a8135a', '#e0b04a', '#fff4f9'], ['Chandan Sandal', '#8a5a2b', '#b8860b', '#fdf6ea'], ['Emerald Zari', '#0b5d4b', '#e0b84a', '#f6fbf8'], ['Mogra White & Red', '#b3202a', '#8a6d1d', '#ffffff'], ['Indigo & Gold', '#2b2f7e', '#d6a838', '#f7f7fd'], ['Rose Gold', '#b76e79', '#8c5a2b', '#fff6f4'], ['Forest & Brass', '#1f4d2b', '#b5892f', '#f6f8ef'], ['Ruby & Pearl', '#9b111e', '#c9b037', '#fdf9f6']].map(([n, pri, acc, bg]) => ({ n, pri, acc, bg, ink: '#2a1a14' }));
  const LAYOUTS = [['Classic Band', 'band', 'bar', 1], ['Side Panel Left', 'sideL', 'underline', 1], ['Round Photo Banner', 'banner', 'card', 1], ['Elegant Centre', 'center', 'underline', 2], ['Side Panel Right', 'sideR', 'bar', 1], ['Minimal Serif', 'minimal', 'underline', 1], ['Band Cards', 'band', 'card', 2], ['Centre Pills', 'center', 'pill', 1], ['Minimal Accent', 'minimal', 'accent', 2], ['Traditional', 'trad', 'underline', 1], ['No photo: Centre', 'npC', 'underline', 1], ['No photo: Band', 'npB', 'card', 1], ['No photo: Side Panel', 'npS', 'bar', 1], ['No photo: Two Columns', 'npC', 'pill', 2]].map(([n, head, sec, cols]) => ({ n, head, sec, cols, photo: !/^np/.test(head) }));
  const DECORS = ['Plain', 'Thin border', 'Double border', 'Corner ornaments', 'Wave ribbons', 'Ganesha full page', 'Ganesha pattern', 'Ganesha + corners', 'Parchment paper', 'Zari border', 'Floral corners', 'Watercolour pink', 'Diamond corners', 'Diamond strip'], DORDER = [5, 6, 7, 8, 9, 10, 11, 12, 13, 0, 1, 2, 3, 4];
  const FONTS = [['Georgia', 'Georgia, serif', 'Georgia, serif'], ['Palatino', '"Palatino Linotype", Palatino, "Book Antiqua", serif', '"Palatino Linotype", Palatino, "Book Antiqua", serif'], ['Trebuchet', '"Trebuchet MS", Tahoma, sans-serif', '"Trebuchet MS", Tahoma, sans-serif'], ['Georgia + Verdana', 'Georgia, serif', 'Verdana, Geneva, sans-serif'], ['Times + Arial', '"Times New Roman", Times, serif', 'Arial, Helvetica, sans-serif']];
  const NL = LAYOUTS.length, OLDT = 20, NEWT = THEMES.length - OLDT, TPD = NL * OLDT, OLD = TPD * DECORS.length, COUNT = OLD + NL * NEWT * DECORS.length; /* new colourways are appended after the original block, so every saved template number keeps its look */
  const tplOf = i => { i = Math.max(0, Math.min(COUNT - 1, i | 0)); let L, T, Dx; if (i < OLD) { L = i % NL; T = Math.floor(i / NL) % OLDT; Dx = Math.floor(i / TPD); } else { const j = i - OLD; L = j % NL; T = OLDT + Math.floor(j / NL) % NEWT; Dx = Math.floor(j / (NL * NEWT)); } const D = DORDER[Dx], F = (L + T + D) % 5; return { i, L, T, D, F, layout: LAYOUTS[L], theme: THEMES[T], decor: D, font: FONTS[F], name: `${LAYOUTS[L].n} · ${THEMES[T].n} · ${DECORS[D]}` }; };

  /* Lord Ganesha: 'auto' follows the template (decorations 6-8); the editor can add him to any template */
  const SANSKRIT = '॥ श्री गणेशाय नमः ॥';
  const ganMode = (st, tpl) => { const m = st.gan || 'auto'; return m !== 'auto' ? m : [5, 7, 8].includes(tpl.decor) ? 'full' : tpl.decor === 6 ? 'tile' : 'none'; };
  const invOf = (st, tpl) => { const t = st.invoke === 'custom' ? st.invokeText : st.invoke; return ganMode(st, tpl) !== 'none' && (!t || /ganesh/i.test(t)) ? SANSKRIT : t; };
  const DEV = /[\u0900-\u097F]/, invFont = (t, px, fam) => DEV.test(t) ? `bold ${Math.round(px * 1.45)}px Karma, Kalam, "Noto Sans Devanagari", sans-serif` : `italic ${px}px ${fam}`;
  const HI = { 'Marriage Biodata': 'विवाह बायोडाटा', 'Personal Details': 'व्यक्तिगत विवरण', 'Education & Career': 'शिक्षा और व्यवसाय', 'Family Details': 'पारिवारिक विवरण', 'About Me': 'मेरे बारे में', 'Partner Expectations': 'जीवनसाथी से अपेक्षाएँ', 'Contact Details': 'संपर्क विवरण', 'Date of Birth': 'जन्म तिथि', 'Time of Birth': 'जन्म समय', 'Place of Birth': 'जन्म स्थान', 'Height': 'ऊँचाई', 'Complexion': 'रंग', 'Blood Group': 'रक्त समूह', 'Marital Status': 'वैवाहिक स्थिति', 'Religion': 'धर्म', 'Caste': 'जाति', 'Gotra': 'गोत्र', 'Rashi': 'राशि', 'Nakshatra': 'नक्षत्र', 'Manglik': 'मांगलिक', 'Diet': 'आहार', 'Education': 'शिक्षा', 'Occupation': 'व्यवसाय', 'Company': 'कंपनी', 'Annual Income': 'वार्षिक आय', 'Work Location': 'कार्य स्थान', "Father's Name": 'पिता का नाम', "Father's Occupation": 'पिता का व्यवसाय', "Mother's Name": 'माता का नाम', "Mother's Occupation": 'माता का व्यवसाय', 'Brothers': 'भाई', 'Sisters': 'बहन', 'Family Type': 'परिवार का प्रकार', 'Family Status': 'पारिवारिक स्थिति', 'Native Place': 'मूल निवास', 'Address': 'पता', 'Phone': 'फ़ोन', 'Email': 'ईमेल' };
  const INVOKE = [['', 'None'], ['|| Shree Ganeshaya Namah ||', 'Shree Ganeshaya Namah'], ['॥ श्री गणेशाय नमः ॥', 'श्री गणेशाय नमः (Hindi)'], ['ॐ', 'Om'], ['|| Jai Shree Krishna ||', 'Jai Shree Krishna'], ['Bismillah ir-Rahman ir-Rahim', 'Bismillah'], ['Ik Onkar', 'Ik Onkar'], ['custom', 'Write my own…']];
  const R = (l, v = '') => ({ l, v });
  const defaults = () => ({
    v: 1, lang: 'en', title: 'Marriage Biodata', name: '', invoke: '|| Shree Ganeshaya Namah ||', invokeText: '', photo: '', photoCfg: { shape: 'auto', zoom: 100, x: 0, y: 0, bgOn: false, bgc: '#ffffff' }, font: 'auto', gan: 'auto', ganPic: 'auto', gOp: 11.5, partPages: false, paper: '', ink: '', secStyle: 'auto', cols: 'auto', border: 'auto', lh: 100, lw: 40, fontScale: 100, auto: true, hideEmpty: true, pri: '', acc: '', touched: false,
    sections: [
      { id: 's1', title: 'Personal Details', show: true, rows: ['Date of Birth', 'Time of Birth', 'Place of Birth', 'Height', 'Complexion', 'Blood Group', 'Marital Status', 'Religion', 'Caste', 'Gotra', 'Rashi', 'Nakshatra', 'Manglik', 'Diet'].map(l => R(l)) },
      { id: 's2', title: 'Education & Career', show: true, rows: ['Education', 'Occupation', 'Company', 'Annual Income', 'Work Location'].map(l => R(l)) },
      { id: 's3', title: 'Family Details', show: true, rows: ["Father's Name", "Father's Occupation", "Mother's Name", "Mother's Occupation", 'Brothers', 'Sisters', 'Family Type', 'Family Status', 'Native Place'].map(l => R(l)) },
      { id: 's4', title: 'About Me', show: true, text: true, rows: [{ l: '', v: '' }] },
      { id: 's5', title: 'Partner Expectations', show: true, text: true, rows: [{ l: '', v: '' }] },
      { id: 's6', title: 'Contact Details', show: true, contact: true, rows: ['Address', 'Phone', 'Email'].map(l => R(l)) }]
  });
  const sample = () => { const d = defaults(); d.name = 'Aarav Sharma'; const set = (s, l, v) => { const r = d.sections[s].rows.find(x => x.l === l); if (r) r.v = v; }; [['Date of Birth', '14 March 1996'], ['Time of Birth', '06:45 AM'], ['Place of Birth', 'Jaipur, Rajasthan'], ['Height', "5'10\""], ['Complexion', 'Fair'], ['Marital Status', 'Never married'], ['Religion', 'Hindu'], ['Caste', 'Brahmin'], ['Diet', 'Vegetarian']].forEach(a => set(0, ...a)); [['Education', 'B.Tech, Computer Science'], ['Occupation', 'Software Engineer'], ['Company', 'Reputed IT company'], ['Annual Income', '₹ 18 LPA'], ['Work Location', 'Bengaluru']].forEach(a => set(1, ...a)); [["Father's Name", 'Rajesh Sharma'], ["Father's Occupation", 'Business'], ["Mother's Name", 'Sunita Sharma'], ["Mother's Occupation", 'Homemaker'], ['Brothers', '1 (younger)'], ['Family Type', 'Nuclear']].forEach(a => set(2, ...a)); d.sections[3].rows[0].v = 'Down to earth and family oriented. I enjoy travelling, music and cooking.'; d.sections[4].rows[0].v = 'A well-educated, caring partner who values family and shares similar values.'; set(5, 'Address', '12, Lake View Road, Jaipur'); set(5, 'Phone', '+91 98xxx xxxxx'); set(5, 'Email', 'name@example.com'); return d; };

  /* ---------- text helpers ---------- */
  const wrap = (x, text, maxW) => { const out = []; for (const para of String(text).split(/\n/)) { const words = para.split(/\s+/).filter(Boolean); let cur = ''; if (!words.length) { out.push(''); continue; } for (const w of words) { const t = cur ? cur + ' ' + w : w; if (x.measureText(t).width > maxW && cur) { out.push(cur); cur = w; } else cur = t; } out.push(cur); } return out; };
  const tr = (st, s) => st.lang === 'hi' && HI[s] ? HI[s] : s;

  /* ---------- geometry per layout ---------- */
  function geo(tpl, st) {
    const h = tpl.layout.head, inv = invOf(st, tpl) ? 1 : 0, g = { head: h, inv, cols: st.cols && st.cols !== 'auto' ? +st.cols : tpl.layout.cols };
    const mainFull = { x: M, w: PW - 2 * M };
    if (h === 'band') { g.bandH = 270; g.photo = { x: PW - M - 190, y: 38 + (inv ? 18 : 0), w: 190, h: 230 }; g.y0 = 320; Object.assign(g, mainFull); }
    else if (h === 'center') { g.photo = { x: PW - M - 200, y: M + (inv ? 40 : 0), w: 200, h: 250 }; g.y0 = M + (inv ? 40 : 0) + 330; Object.assign(g, mainFull); }
    else if (h === 'banner') { g.bandH = 330; g.photo = { x: PW - M - 250, y: 40, w: 250, h: 250 }; g.y0 = 380; Object.assign(g, mainFull); }
    else if (h === 'minimal') { g.photo = { x: M, y: M + (inv ? 40 : 0), w: 210, h: 260 }; g.y0 = M + (inv ? 40 : 0) + 320; Object.assign(g, mainFull); }
    else if (h === 'trad') { g.photo = { x: (PW - 210) / 2, y: 170, w: 210, h: 260 }; g.y0 = 600; Object.assign(g, mainFull); }
    else if (h === 'npC') { g.y0 = M + (inv ? 50 : 0) + 330; Object.assign(g, mainFull); }
    else if (h === 'npB') { g.bandH = 250; g.y0 = 300; Object.assign(g, mainFull); }
    else if (h === 'npS') { g.head = 'sideL'; g.sbW = 340; g.sideX = 0; g.x = g.sbW + 50; g.w = PW - g.sbW - 50 - M; g.y0 = M + 20; }
    else { g.sbW = 390; g.photo = { x: 35, y: 60, w: 320, h: 380 }; g.sideX = h === 'sideL' ? 0 : PW - g.sbW; g.x = h === 'sideL' ? g.sbW + 50 : M; g.w = PW - g.sbW - 50 - M; g.y0 = M + (inv ? 40 : 0) + 170; if (h === 'sideR') g.photo.x = PW - g.sbW + 35; }
    return g;
  }
  const regionsFor = (g, page) => { const y = page === 0 ? g.y0 : M, hh = PH - M - y, cols = g.cols; if (cols === 1) return [{ page, x: g.x, y, w: g.w, h: hh }]; const gap = 44, w = (g.w - gap) / 2; return [{ page, x: g.x, y, w, h: hh }, { page, x: g.x + w + gap, y, w, h: hh }]; };

  /* ---------- layout planning (measure only) ---------- */
  function plan(st, tpl, sc, mctx) {
    const g = geo(tpl, st), fs = 25 * sc, lh = fs * 1.38 * (st.lh || 100) / 100, fam = fontOf(st, tpl), style = st.secStyle && st.secStyle !== 'auto' ? st.secStyle : tpl.layout.sec, items = [];
    const x = mctx; x.font = `${fs}px ${fam.body}`;
    const sideContact = (g.head === 'sideL' || g.head === 'sideR');
    let regs = [...regionsFor(g, 0)], ri = 0, y = regs[0].y, pages = 1;
    const nextRegion = () => { ri++; if (!regs[ri]) { pages++; regs.push(...regionsFor(g, pages - 1)); } y = regs[ri].y; };
    const secs = st.sections.filter(s => s.show);
    const rowsOf = s => s.rows.filter(r => !st.hideEmpty || String(r.v).trim());
    const flowSecs = secs.filter(s => !(sideContact && s.contact));
    let placed = false;
    for (const s of flowSecs) {
      const rows = rowsOf(s); if (!rows.length) continue;
      if (st.partPages && placed) { const cp = regs[ri].page; while (regs[ri].page === cp) nextRegion(); }
      placed = true;
      const hh = style === 'pill' ? fs * 2.3 : fs * 2.15, title = tr(st, s.title), lw = Math.min(regs[ri].w * .4, 300 * sc + 40);
      const meas = (r, w) => { x.font = `bold ${fs}px ${fam.body}`; const ll = s.text ? [] : wrap(x, tr(st, r.l), lw - 14); x.font = `${fs}px ${fam.body}`; const vl = wrap(x, r.v, s.text ? w : w - lw - 10); return { ll, vl, h: Math.max(ll.length, vl.length, 1) * lh + fs * .5 }; };
      let firstRow = meas(rows[0], regs[ri].w); if (y + hh + firstRow.h > regs[ri].y + regs[ri].h && y > regs[ri].y + 4) nextRegion();
      let start = { ri, y }; items.push({ t: 'sec', title, x: regs[ri].x, y, w: regs[ri].w, h: hh, page: regs[ri].page, style, fs }); y += hh + fs * .3;
      const closeBox = () => { if (style === 'card' || style === 'accent') items.push({ t: 'box', style, x: regs[start.ri].x, y: start.y, w: regs[start.ri].w, h: y - start.y, page: regs[start.ri].page, pad: 18 }); };
      for (const r of rows) {
        const reg = () => regs[ri], mr = () => meas(r, reg().w); let m = mr();
        if (y + m.h > reg().y + reg().h) { closeBox(); nextRegion(); m = mr(); start = { ri, y }; }
        items.push({ t: 'row', r, text: !!s.text, ll: m.ll, vl: m.vl, x: reg().x, y, w: reg().w, lw: s.text ? 0 : Math.min(reg().w * (st.lw || 40) / 100, 300 * sc + 40), h: m.h, page: reg().page, fs, lh, label: tr(st, r.l) }); y += m.h;
      }
      closeBox(); y += fs * 1.5;
    }
    if (sideContact) { const s = secs.find(q => q.contact); if (s) { const rows = rowsOf(s); if (rows.length) { let yy = (g.photo ? g.photo.y + g.photo.h : 640) + 50; const sx = g.sideX + 40, sw = g.sbW - 80; items.push({ t: 'sec', title: tr(st, s.title), x: sx, y: yy, w: sw, h: fs * 2, page: 0, style: 'side', fs }); yy += fs * 2.2; for (const r of rows) { x.font = `bold ${fs * .9}px ${fam.body}`; const ll = wrap(x, tr(st, r.l), sw), vl = (x.font = `${fs * .95}px ${fam.body}`, wrap(x, r.v, sw)), h = (ll.length + vl.length) * lh * .95 + fs * .6; items.push({ t: 'srow', r, ll, vl, x: sx, y: yy, w: sw, h, page: 0, fs, lh: lh * .95 }); yy += h; } } } }
    return { items, pages, g, fs };
  }
  const fontOf = (st, tpl) => { const f = st.font === 'auto' ? tpl.font : FONTS[+st.font] || tpl.font; return { head: f[1], body: f[2] }; };
  const colsOf = (st, tpl) => { const t = tpl.theme, pri = st.pri || t.pri, acc = st.acc || t.acc; return { pri, acc, bg: st.paper || t.bg, ink: st.ink || t.ink, tint: mixHex(pri, '#ffffff', .91), soft: mixHex(pri, '#ffffff', .75) }; };
  const imgCache = new Map(), loadImg = src => new Promise(res => { if (!src) return res(null); if (imgCache.has(src)) return res(imgCache.get(src)); const im = new Image(); im.onload = () => { imgCache.set(src, im); res(im); }; im.onerror = () => res(null); im.src = src; });

  /* ---------- drawing ---------- */
  function shapePath(x, r, shape) { const { x: X, y: Y, w, h } = r; x.beginPath(); if (shape === 'circle') x.arc(X + w / 2, Y + h / 2, Math.min(w, h) / 2, 0, 7); else if (shape === 'oval') x.ellipse(X + w / 2, Y + h / 2, w / 2, h / 2, 0, 0, 7); else if (shape === 'arch') { x.moveTo(X, Y + h); x.lineTo(X, Y + w / 2); x.arc(X + w / 2, Y + w / 2, w / 2, Math.PI, 0); x.lineTo(X + w, Y + h); x.closePath(); } else if (shape === 'rounded') { const q = Math.min(w, h) * .12; x.moveTo(X + q, Y); x.arcTo(X + w, Y, X + w, Y + h, q); x.arcTo(X + w, Y + h, X, Y + h, q); x.arcTo(X, Y + h, X, Y, q); x.arcTo(X, Y, X + w, Y, q); x.closePath(); } else x.rect(X, Y, w, h); }
  function drawPhoto(x, r, img, st, tpl, C) {
    let shape = st.photoCfg.shape; if (shape === 'auto') shape = { band: 'rounded', center: 'rounded', banner: 'circle', minimal: 'rect', trad: 'arch', sideL: 'rounded', sideR: 'rounded' }[tpl.layout.head];
    if (shape === 'circle') { const d = Math.min(r.w, r.h); r = { x: r.x + (r.w - d) / 2, y: r.y + (r.h - d) / 2, w: d, h: d }; }
    x.save(); x.shadowColor = 'rgba(0,0,0,.22)'; x.shadowBlur = 18; x.shadowOffsetY = 6; shapePath(x, r, shape); x.fillStyle = '#fff'; x.fill(); x.restore();
    x.save(); shapePath(x, r, shape); x.clip();
    if (img) { const cfg = st.photoCfg, s = Math.max(r.w / img.width, r.h / img.height) * cfg.zoom / 100, w = img.width * s, h = img.height * s; x.drawImage(img, r.x + (r.w - w) / 2 + cfg.x / 100 * r.w, r.y + (r.h - h) / 2 + cfg.y / 100 * r.h, w, h); }
    else { x.fillStyle = C.tint; x.fillRect(r.x, r.y, r.w, r.h); x.fillStyle = C.soft; x.beginPath(); x.arc(r.x + r.w / 2, r.y + r.h * .38, r.w * .2, 0, 7); x.fill(); x.beginPath(); x.ellipse(r.x + r.w / 2, r.y + r.h * 1.02, r.w * .38, r.h * .34, 0, 0, 7); x.fill(); x.fillStyle = C.pri; x.globalAlpha = .6; x.font = `${r.w * .1}px sans-serif`; x.textAlign = 'center'; x.fillText('Photo', r.x + r.w / 2, r.y + r.h * .94); x.globalAlpha = 1; x.textAlign = 'left'; }
    x.restore(); x.save(); shapePath(x, r, shape); x.lineWidth = 8; x.strokeStyle = C.acc; x.stroke(); x.restore();
  }
  /* ---------- paper and ornaments for the newer decorations ---------- */
  const rnd = seed => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  function bgStyle(x, C, D) {
    if (D === 8) {   /* aged parchment */
      const gr = x.createRadialGradient(PW / 2, PH / 2, 120, PW / 2, PH / 2, PH * .75); gr.addColorStop(0, '#f8ecd2'); gr.addColorStop(1, '#e2c68c'); x.fillStyle = gr; x.fillRect(0, 0, PW, PH);
      const r = rnd(7); for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(120,80,30,${.03 + r() * .05})`; x.fillRect(r() * PW, r() * PH, 1 + r() * 2.2, 1 + r() * 2.2); }
      for (let i = 0; i < 14; i++) { const cx = r() * PW, cy = r() * PH, g2 = x.createRadialGradient(cx, cy, 0, cx, cy, 90 + r() * 160); g2.addColorStop(0, 'rgba(150,100,40,.07)'); g2.addColorStop(1, 'rgba(150,100,40,0)'); x.fillStyle = g2; x.fillRect(0, 0, PW, PH); }
    } else if (D === 11) {   /* pink watercolour wash */
      const r = rnd(11); for (let i = 0; i < 12; i++) { const cx = r() * PW, cy = r() * PH, rad = 260 + r() * 360, g2 = x.createRadialGradient(cx, cy, 0, cx, cy, rad); g2.addColorStop(0, mixHex(C.pri, '#ffffff', .72) + '88'); g2.addColorStop(1, mixHex(C.pri, '#ffffff', .72) + '00'); x.fillStyle = g2; x.fillRect(0, 0, PW, PH); }
    }
  }
  function vineCorner(x, X, Y, sx, sy, col, size, lw) {
    x.save(); x.translate(X, Y); x.scale(sx * size / 100, sy * size / 100); x.strokeStyle = col; x.fillStyle = col; x.lineCap = 'round'; x.lineWidth = lw * 100 / size;
    const spiral = (cx, cy, r, a0, dir) => { x.beginPath(); for (let t = 0; t <= 1.001; t += .03) { const a = a0 + dir * t * 8.5, rr = r * (1 - t * .86), px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr; t ? x.lineTo(px, py) : x.moveTo(px, py); } x.stroke(); };
    const leaf = (px, py, ang, len) => { x.save(); x.translate(px, py); x.rotate(ang); x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(len * .5, -len * .38, len, 0); x.quadraticCurveTo(len * .5, len * .38, 0, 0); x.fill(); x.restore(); };
    x.beginPath(); x.moveTo(6, 6); x.bezierCurveTo(50, 34, 100, -6, 168, 24); x.stroke(); x.beginPath(); x.moveTo(6, 6); x.bezierCurveTo(34, 50, -6, 100, 24, 168); x.stroke();
    spiral(176, 36, 14, 3.3, 1); spiral(36, 176, 14, 3.3, -1); spiral(86, 44, 11, 0, 1); spiral(44, 86, 11, 0, -1);
    for (const [px, py, a] of [[40, 26, -.5], [70, 30, .5], [112, 18, -.4], [140, 34, .4]]) { leaf(px, py, a, 15); leaf(py, px, Math.PI / 2 - a, 15); }
    for (let k = 0; k < 6; k++) leaf(14, 14, k * 1.0472 + .3, 20); x.beginPath(); x.arc(14, 14, 5, 0, 7); x.fillStyle = '#ffffff'; x.fill(); x.stroke();
    x.restore();
  }
  const diamond = (x, cx, cy, r) => { x.beginPath(); x.moveTo(cx, cy - r); x.lineTo(cx + r, cy); x.lineTo(cx, cy + r); x.lineTo(cx - r, cy); x.closePath(); };
  const decorOf = (st, tpl) => st && st.border && st.border !== 'auto' ? +st.border : tpl.decor === 5 ? 1 : tpl.decor === 6 ? 2 : tpl.decor === 7 ? 3 : tpl.decor;
  function decor(x, tpl, C, g, page, st) {
    const D = decorOf(st, tpl); x.save(); x.lineJoin = 'round';
    if (D === 1) { x.strokeStyle = C.acc; x.lineWidth = 3; x.strokeRect(26, 26, PW - 52, PH - 52); }
    else if (D === 2) { x.strokeStyle = C.pri; x.lineWidth = 8; x.strokeRect(22, 22, PW - 44, PH - 44); x.strokeStyle = C.acc; x.lineWidth = 2; x.strokeRect(40, 40, PW - 80, PH - 80); }
    else if (D === 3) { x.strokeStyle = C.acc; x.fillStyle = C.acc; x.lineWidth = 3; for (const [cx, cy, sx, sy] of [[34, 34, 1, 1], [PW - 34, 34, -1, 1], [34, PH - 34, 1, -1], [PW - 34, PH - 34, -1, -1]]) { x.beginPath(); x.moveTo(cx, cy + sy * 120); x.lineTo(cx, cy); x.lineTo(cx + sx * 120, cy); x.stroke(); x.beginPath(); x.moveTo(cx + sx * 16, cy + sy * 16); x.lineTo(cx + sx * 16, cy + sy * 70); x.moveTo(cx + sx * 16, cy + sy * 16); x.lineTo(cx + sx * 70, cy + sy * 16); x.lineWidth = 1.5; x.stroke(); x.lineWidth = 3; x.beginPath(); x.arc(cx + sx * 16, cy + sy * 16, 7, 0, 7); x.fill(); } }
    else if (D === 4) { const wave = (y0, up, col, a) => { x.fillStyle = col; x.globalAlpha = a; x.beginPath(); x.moveTo(0, up ? 0 : PH); x.lineTo(0, y0); for (let i = 0; i <= PW; i += 20) x.lineTo(i, y0 + Math.sin(i / 120 + (up ? 0 : 2)) * 14); x.lineTo(PW, up ? 0 : PH); x.closePath(); x.fill(); x.globalAlpha = 1; }; wave(g.head === 'band' || g.head === 'banner' ? -40 : 46, true, C.acc, .55); wave(PH - 50, false, C.pri, .9); wave(PH - 28, false, C.acc, .7); }
    else if (D === 9) {   /* zari border: a band of small diamonds */
      x.fillStyle = C.pri; x.fillRect(14, 14, PW - 28, 36); x.fillRect(14, PH - 50, PW - 28, 36); x.fillRect(14, 14, 36, PH - 28); x.fillRect(PW - 50, 14, 36, PH - 28);
      x.fillStyle = C.acc; for (let t = 32; t < PW - 20; t += 28) { diamond(x, t, 32, 7); x.fill(); diamond(x, t, PH - 32, 7); x.fill(); } for (let t = 32; t < PH - 20; t += 28) { diamond(x, 32, t, 7); x.fill(); diamond(x, PW - 32, t, 7); x.fill(); }
      x.strokeStyle = C.acc; x.lineWidth = 2.5; x.strokeRect(58, 58, PW - 116, PH - 116); x.lineWidth = 1.5; x.strokeRect(8, 8, PW - 16, PH - 16);
    } else if (D === 10 || D === 11) { const col = D === 11 ? mixHex(C.pri, '#ffffff', .35) : C.acc; for (const [cx, cy, sx, sy] of [[26, 26, 1, 1], [PW - 26, 26, -1, 1], [26, PH - 26, 1, -1], [PW - 26, PH - 26, -1, -1]]) vineCorner(x, cx, cy, sx, sy, col, D === 11 ? 190 : 150, 2.6); }
    else if (D === 12) {   /* nested diamonds in the corners with a hairline frame */
      x.strokeStyle = C.acc; x.lineWidth = 1.6; x.strokeRect(30, 30, PW - 60, PH - 60);
      for (const [cx, cy] of [[46, 46], [PW - 46, 46], [46, PH - 46], [PW - 46, PH - 46]]) { x.fillStyle = C.bg; diamond(x, cx, cy, 34); x.fill(); x.strokeStyle = C.acc; x.lineWidth = 2.4; x.stroke(); diamond(x, cx, cy, 22); x.stroke(); x.fillStyle = C.pri; diamond(x, cx, cy, 11); x.fill(); }
      x.fillStyle = C.acc; for (const [cx, cy] of [[PW / 2, 30], [PW / 2, PH - 30], [30, PH / 2], [PW - 30, PH / 2]]) { x.beginPath(); x.arc(cx, cy, 5, 0, 7); x.fill(); }
    } else if (D === 13) {   /* a repeating diamond and circle strip, top and bottom */
      const cols = [C.pri, C.acc, mixHex(C.pri, '#ffffff', .45)];
      for (const y0 of [0, PH - 38]) { x.fillStyle = mixHex(C.pri, '#ffffff', .9); x.fillRect(0, y0, PW, 38); for (let t = 0, k = 0; t < PW + 40; t += 38, k++) { x.fillStyle = cols[k % 3]; if (k % 2) { x.beginPath(); x.arc(t + 19, y0 + 19, 9, 0, 7); x.fill(); } else { diamond(x, t + 19, y0 + 19, 13); x.fill(); } } }
    }
    x.restore();
  }
  function paintPage(x, st, tpl, P, page, photoImg) {
    const C = colsOf(st, tpl), g = P.g, fam = fontOf(st, tpl), L = tpl.layout, fs = P.fs;
    x.fillStyle = C.bg; x.fillRect(0, 0, PW, PH); x.textBaseline = 'alphabetic'; x.textAlign = 'left';
    const gm = ganMode(st, tpl);
    bgStyle(x, C, decorOf(st, tpl));
    if (P.gimg && gm === 'tile') GANESHA.tile(x, P.gimg, PW, PH, Math.min(.9, (st.gOp || 11.5) * .02), 170, C.pri);
    else if (P.gimg && gm === 'full') { const mx = g.sbW ? (g.head === 'sideL' ? g.sideX + g.sbW + (PW - g.sideX - g.sbW) / 2 : g.sideX / 2) : PW / 2; GANESHA.draw(x, P.gimg, mx, PH / 2 + 10, (g.sbW ? PW - g.sbW : PW) * .92, PH * .86, Math.min(.9, (st.gOp || 11.5) * .02)); }
    if (g.sbW) { x.fillStyle = C.pri; x.fillRect(g.sideX, 0, g.sbW, PH); x.fillStyle = C.acc; x.fillRect(g.sideX + (g.head === 'sideL' ? g.sbW - 8 : 0), 0, 8, PH); }
    decor(x, tpl, C, g, page, st);
    const invText = invOf(st, tpl), title = tr(st, st.title), name = st.name || 'Full Name';
    const ctr = (t, y, font, col) => { x.font = font; x.fillStyle = col; x.textAlign = 'center'; x.fillText(t, PW / 2, y); x.textAlign = 'left'; };
    const fit = (t, font, maxW, px) => { let s = px; do { x.font = font.replace('#', s); if (x.measureText(t).width <= maxW || s < 24) break; s -= 3; } while (true); return s; };
    if (page === 0) {
      if (L.head === 'band') { x.fillStyle = C.pri; x.fillRect(0, 0, PW, g.bandH); x.fillStyle = C.acc; x.fillRect(0, g.bandH, PW, 8); if (invText) { x.font = invFont(invText, 24, fam.head); x.fillStyle = C.acc; x.textAlign = 'center'; x.fillText(invText, (PW - 190 - M) / 2 + 20, 52); x.textAlign = 'left'; } const w = PW - 190 - M * 2 - 30, s = fit(name, `bold #px ${fam.head}`, w, 62); x.font = `bold ${s}px ${fam.head}`; x.fillStyle = '#fff'; x.fillText(name, M, 150 + (invText ? 10 : 0), w); x.font = `26px ${fam.body}`; x.fillStyle = C.acc; x.fillText(title, M, 200 + (invText ? 10 : 0)); }
      else if (L.head === 'npC') { if (invText) ctr(invText, 92, invFont(invText, 30, fam.head), C.pri); const s = fit(name, `bold #px ${fam.head}`, PW - 2 * M, 76); x.font = `bold ${s}px ${fam.head}`; x.fillStyle = C.pri; x.textAlign = 'center'; x.fillText(name, PW / 2, 215, PW - 2 * M); x.font = `30px ${fam.body}`; x.fillStyle = C.ink; x.fillText(title, PW / 2, 272); x.textAlign = 'left'; x.fillStyle = C.acc; x.fillRect(PW / 2 - 190, 306, 380, 4); x.beginPath(); x.moveTo(PW / 2, 292); x.lineTo(PW / 2 + 14, 308); x.lineTo(PW / 2, 324); x.lineTo(PW / 2 - 14, 308); x.fill(); }
      else if (L.head === 'npB') { x.fillStyle = C.pri; x.fillRect(0, 0, PW, g.bandH); x.fillStyle = C.acc; x.fillRect(0, g.bandH, PW, 8); if (invText) ctr(invText, 70, invFont(invText, 28, fam.head), C.acc); const s = fit(name, `bold #px ${fam.head}`, PW - 2 * M, 74); x.font = `bold ${s}px ${fam.head}`; x.fillStyle = '#fff'; x.textAlign = 'center'; x.fillText(name, PW / 2, 160, PW - 2 * M); x.font = `29px ${fam.body}`; x.fillStyle = C.acc; x.fillText(title, PW / 2, 214); x.textAlign = 'left'; }
      else if (L.head === 'npS') { const cx = g.sbW / 2; x.beginPath(); x.arc(cx, 150, 78, 0, 7); x.fillStyle = C.acc; x.fill(); x.beginPath(); x.arc(cx, 150, 68, 0, 7); x.fillStyle = C.pri; x.fill(); x.font = `bold 84px ${fam.head}`; x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText((name.trim()[0] || 'A').toUpperCase(), cx, 156); x.textBaseline = 'alphabetic'; const words = name.split(/\s+/).filter(Boolean); let yy = 300; for (const wd of words.slice(0, 4)) { const s = fit(wd, `bold #px ${fam.head}`, g.sbW - 60, 50); x.font = `bold ${s}px ${fam.head}`; x.fillStyle = '#fff'; x.fillText(wd, cx, yy); yy += s + 12; } x.font = `24px ${fam.body}`; x.fillStyle = C.acc; x.fillText(title, cx, yy + 14); x.fillStyle = C.acc; x.fillRect(cx - 50, yy + 36, 100, 4); if (invText) { x.font = invFont(invText, 22, fam.head); x.fillStyle = C.acc; x.fillText(invText, cx, 56, g.sbW - 30); } x.textAlign = 'left'; }
      else if (L.head === 'banner') { x.fillStyle = C.pri; x.fillRect(0, 0, PW, g.bandH); x.fillStyle = C.acc; x.fillRect(0, g.bandH - 10, PW, 10); if (invText) { x.font = invFont(invText, 24, fam.head); x.fillStyle = C.acc; x.fillText(invText, M, 60); } const w = PW - 250 - M * 2 - 40, s = fit(name, `bold #px ${fam.head}`, w, 66); x.font = `bold ${s}px ${fam.head}`; x.fillStyle = '#fff'; x.fillText(name, M, 175, w); x.font = `28px ${fam.body}`; x.fillStyle = C.acc; x.fillText(title, M, 228); }
      else if (L.head === 'center') { if (invText) ctr(invText, M + 10, invFont(invText, 25, fam.head), C.acc); const w = PW - 200 - M * 2 - 30, y0 = M + (g.inv ? 40 : 0); const s = fit(name, `bold #px ${fam.head}`, w, 62); x.font = `bold ${s}px ${fam.head}`; x.fillStyle = C.pri; x.textAlign = 'center'; x.fillText(name, M + w / 2, y0 + 120, w); x.font = `28px ${fam.body}`; x.fillStyle = C.ink; x.fillText(title, M + w / 2, y0 + 175); x.textAlign = 'left'; x.fillStyle = C.acc; x.fillRect(M + w / 2 - 90, y0 + 205, 180, 4); x.fillStyle = C.pri; x.fillRect(M, y0 + 290, PW - 2 * M, 3); }
      else if (L.head === 'minimal') { const y0 = M + (g.inv ? 40 : 0); if (invText) { x.font = invFont(invText, 24, fam.head); x.fillStyle = C.acc; x.fillText(invText, M, M + 14); } const tx = M + 210 + 50, w = PW - tx - M, s = fit(name, `bold #px ${fam.head}`, w, 64); x.font = `bold ${s}px ${fam.head}`; x.fillStyle = C.pri; x.fillText(name, tx, y0 + 110, w); x.font = `28px ${fam.body}`; x.fillStyle = C.ink; x.fillText(title, tx, y0 + 165); x.fillStyle = C.acc; x.fillRect(tx, y0 + 195, 140, 5); x.fillStyle = C.pri; x.fillRect(M, y0 + 290, PW - 2 * M, 3); }
      else if (L.head === 'trad') { if (invText) ctr(invText, 88, invFont(invText, 30, fam.head), C.pri); ctr(title, 140, `26px ${fam.body}`, C.ink); const ys = 505, s = fit(name, `bold #px ${fam.head}`, PW - 2 * M, 62); x.font = `bold ${s}px ${fam.head}`; x.fillStyle = C.pri; x.textAlign = 'center'; x.fillText(name, PW / 2, ys + 20, PW - 2 * M); x.textAlign = 'left'; x.fillStyle = C.acc; x.fillRect(PW / 2 - 140, ys + 45, 280, 4); x.beginPath(); x.arc(PW / 2, ys + 47, 9, 0, 7); x.fillStyle = C.pri; x.fill(); }
      else { /* side panels: name in main */ const mx = g.x, w = g.w, y0 = M + (g.inv ? 40 : 0); if (invText) { x.font = invFont(invText, 24, fam.head); x.fillStyle = C.acc; x.fillText(invText, mx, M + 10); } const s = fit(name, `bold #px ${fam.head}`, w, 60); x.font = `bold ${s}px ${fam.head}`; x.fillStyle = C.pri; x.fillText(name, mx, y0 + 70, w); x.font = `27px ${fam.body}`; x.fillStyle = C.ink; x.fillText(title, mx, y0 + 118); x.fillStyle = C.acc; x.fillRect(mx, y0 + 138, 140, 5); }
      if (g.photo) drawPhoto(x, g.photo, photoImg, st, tpl, C);
    }
    for (const it of P.items) {
      if (it.page !== page) continue;
      if (it.t === 'box') { if (it.style === 'card') { x.fillStyle = C.tint; x.strokeStyle = C.soft; x.lineWidth = 2; const X = it.x - it.pad, Y = it.y - 10, W = it.w + it.pad * 2, H = it.h + 6; x.beginPath(); x.roundRect ? x.roundRect(X, Y, W, H, 18) : x.rect(X, Y, W, H); x.fill(); x.stroke(); } else { x.fillStyle = C.acc; x.fillRect(it.x - 22, it.y, 7, it.h - 6); } }
    }
    for (const it of P.items) {
      if (it.page !== page) continue;
      if (it.t === 'sec') {
        const fsz = it.fs * 1.12; x.font = `bold ${fsz}px ${fam.head}`; const ty = it.y + it.h * .68;
        if (it.style === 'bar') { x.fillStyle = C.pri; x.fillRect(it.x, it.y, it.w, it.h); x.fillStyle = C.acc; x.fillRect(it.x, it.y, 8, it.h); x.fillStyle = '#fff'; x.fillText(it.title, it.x + 22, ty); }
        else if (it.style === 'pill') { const w = x.measureText(it.title).width + 54; x.fillStyle = C.pri; x.beginPath(); x.roundRect ? x.roundRect(it.x, it.y, w, it.h * .84, it.h) : x.rect(it.x, it.y, w, it.h * .84); x.fill(); x.fillStyle = '#fff'; x.fillText(it.title, it.x + 27, it.y + it.h * .6); x.fillStyle = C.acc; x.fillRect(it.x + w + 14, it.y + it.h * .4, it.w - w - 14, 2); }
        else if (it.style === 'side') { x.font = `bold ${it.fs * 1.1}px ${fam.head}`; x.fillStyle = C.acc; x.fillText(it.title, it.x, it.y + it.h * .7); x.fillRect(it.x, it.y + it.h * .9, it.w, 2); }
        else { x.fillStyle = C.pri; x.fillText(it.title, it.style === 'accent' ? it.x + 2 : it.x, ty); if (it.style === 'underline') { x.fillStyle = C.acc; x.fillRect(it.x, it.y + it.h - 4, it.w, 3); x.fillStyle = C.pri; x.fillRect(it.x, it.y + it.h - 4, Math.min(120, it.w), 3); } }
      } else if (it.t === 'row') {
        x.fillStyle = C.ink; const top = it.y + it.fs * 1.02; if (it.text) { x.font = `${it.fs}px ${fam.body}`; it.vl.forEach((l, i) => x.fillText(l, it.x, top + i * it.lh)); } else { x.font = `bold ${it.fs}px ${fam.body}`; x.fillStyle = mixHex(C.pri, '#000000', .1); it.ll.forEach((l, i) => x.fillText(l, it.x, top + i * it.lh)); x.font = `${it.fs}px ${fam.body}`; x.fillStyle = C.ink; x.fillText(':', it.x + it.lw - 12, top); it.vl.forEach((l, i) => x.fillText(l, it.x + it.lw + 6, top + i * it.lh)); }
      } else if (it.t === 'srow') {
        let yy = it.y + it.fs; x.font = `bold ${it.fs * .9}px ${fam.body}`; x.fillStyle = C.acc; it.ll.forEach(l => { x.fillText(l, it.x, yy); yy += it.lh; }); x.font = `${it.fs * .95}px ${fam.body}`; x.fillStyle = '#ffffff'; it.vl.forEach(l => { x.fillText(l, it.x, yy); yy += it.lh; });
      }
    }
  }
  const mctx = document.createElement('canvas').getContext('2d');
  async function renderPages(st, tpl, f = 1) {
    try { await Promise.all([document.fonts.load('bold 24px Karma', SANSKRIT), document.fonts.load('30px Karma', 'ॐ')]); } catch (e) { }
    const img = await loadImg(st.photoShown || st.photo); let P = null, sc = Math.max(.5, st.fontScale / 100);
    if (st.auto && !st.partPages) { for (let s = Math.min(1.2, sc * 1.2); s >= .62; s -= .04) { P = plan(st, tpl, s, mctx); if (P.pages === 1) break; } if (P.pages > 1) P = plan(st, tpl, .8, mctx); } else P = plan(st, tpl, sc, mctx);
    if (ganMode(st, tpl) !== 'none' && window.GANESHA) { try { P.gimg = await GANESHA.load(GANESHA.pickFor(st, tpl)); } catch (e) { P.gimg = null; } }
    const pages = []; for (let p = 0; p < P.pages; p++) { const c = document.createElement('canvas'); c.width = PW * f; c.height = PH * f; const x = c.getContext('2d'); x.scale(f, f); paintPage(x, st, tpl, P, p, img); pages.push(c); } return pages;
  }

  /* ---------- state ---------- */
  const KEY = 'sutrapix.biodata.v1'; let state;
  const load = () => { try { const j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (j && j.sections) return { ...defaults(), ...j }; } catch (e) { } return null; };
  const persist = () => { cloudPush(); try { localStorage.setItem(KEY, JSON.stringify({ ...state, photoShown: '' })); } catch (e) { toast('Could not save in this browser (storage full or blocked). Use "Save data file" instead.'); } };
  state = load() || defaults();
  /* saves through the app's own save system (folder / Save As / share sheet), then says where the file went */
  const download = async (blob, name) => {
    let res; try { res = await Platform.save(blob, name, { tool: 'biodata' }); } catch (e) { res = { ok: false, error: e.message }; }
    if (res.ok) { if (window.PKSaved) PKSaved(name, blob.size, res); else toast('Saved to ' + res.where); }
    else if (res.canceled) PKNotify.info('Not saved', 'You closed the save window, so nothing was written.');
    else PKNotify.fail('Could not save ' + name, res.error || 'The device did not accept the file.', { help: PKNotify.explain(res.error, 'save'), actions: [['Try again', () => download(blob, name)]] });
    return res;
  };
  const downscale = async (file) => { const c = await loadCanvas(file), k = Math.min(1, 700 / Math.max(c.width, c.height)), s = k < 1 ? resample(c, Math.round(c.width * k), Math.round(c.height * k)) : c; return s.toDataURL('image/jpeg', .88); };
  const dataToCanvas = async url => { const im = await loadImg(url), c = mk(im.width, im.height); c.getContext('2d').drawImage(im, 0, 0); return c; };
  async function refreshPhoto() { if (!state.photo) { state.photoShown = ''; return; } if (!state.photoCfg.bgOn) { state.photoShown = ''; return; } const c = await dataToCanvas(state.photo), cut = await cutOut(c, { method: 'person', tol: 40, edge: -1, soft: 1.5, clean: true }), out = placeOnBackground(cut, { style: 'solid', bgc: state.photoCfg.bgc === 'custom' ? '#ffffff' : state.photoCfg.bgc, custom: state.photoCfg.bgc }); state.photoShown = out.toDataURL('image/jpeg', .9); }


  /* ---------- optional cloud backup: asked once, then saved automatically; the admin sees it in the panel ---------- */
  const CK = 'pk-cloud', cloudOn = () => localStorage.getItem(CK) === 'yes' && !!(window.PK && PK.api) && (!window.PKMode || PKMode.net());
  let cloudT = 0;
  const cloudSend = () => { if (!cloudOn() || !state.touched) return; fetch(PK.api + '/api/biodata', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true, body: JSON.stringify({ vid: PK.vid(), auth: (window.PKAccount && PKAccount.token()) || undefined, consent: true, platform: PK.platform, ver: (window.PK_CONFIG || {}).version, tpl: +(localStorage.getItem(KEY + '.tpl') || 0), name: state.name, data: { ...state, photoShown: '' } }) }).then(r => { if (r.ok) PK.event('biodata', { detail: 'cloud saved' }); }).catch(() => { }); };
  const cloudPush = () => { if (!cloudOn()) return; clearTimeout(cloudT); cloudT = setTimeout(cloudSend, 4000); };
  addEventListener('online', () => cloudPush()); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && cloudOn()) { clearTimeout(cloudT); cloudSend(); } });
  async function cloudMenu(rebuild) {
    if (!window.PK || !PK.api) { toast('Cloud backup needs the online version of Sutrapix.'); return; }
    const { S, base, esc } = await PK.ui(), on = localStorage.getItem(CK) === 'yes';
    const r = await S.fire({ ...base, title: 'Cloud backup', showCancelButton: true, showDenyButton: true, confirmButtonText: on ? 'Keep it on' : 'Turn on', denyButtonText: on ? 'Turn off and delete my copy' : 'Restore with a code', cancelButtonText: 'Close', reverseButtons: false,
      html: `<div class="pk-left"><p>${on ? 'Your biodata is saved automatically to Sutrapix servers, so it is still here after you leave, clear this browser or change phone.' : 'Turn on to save your biodata automatically to Sutrapix servers, so it is still here after you leave, clear this browser or change phone.'}</p><p>Only your biodata details are sent. The Sutrapix team can see them to give support. You can turn this off and delete your copy at any time.</p><p>Your backup code: <b style="user-select:all">${esc(PK.vid())}</b><br><small>Keep it to restore on another device.</small></p></div>` });
    if (r.isConfirmed && !on) { localStorage.setItem(CK, 'yes'); PK.event('consent', { detail: 'biodata cloud on' }); cloudSend(); toast('Cloud backup is on.'); }
    else if (r.isDenied && on) { localStorage.setItem(CK, 'no'); clearTimeout(cloudT); try { await fetch(PK.api + '/api/biodata/' + PK.vid(), { method: 'DELETE' }); } catch (e) { } PK.event('consent', { detail: 'biodata cloud off' }); toast('Cloud backup is off and your copy was deleted.'); }
    else if (r.isDenied && !on) {
      const c = await S.fire({ ...base, title: 'Restore with a code', input: 'text', inputPlaceholder: 'Paste your backup code', showCancelButton: true, confirmButtonText: 'Restore' });
      if (c.isConfirmed && /^[a-f0-9]{24}$/.test((c.value || '').trim())) {
        try { const j = await (await fetch(PK.api + '/api/biodata/' + c.value.trim())).json(); if (!j.found) { toast('No backup found for that code.'); return; } state = { ...defaults(), ...j.data, touched: true }; persist(); rebuild && rebuild(); PK.event('biodata', { detail: 'restored' }); toast('Your biodata is back.'); } catch (e) { toast('Could not reach the server.'); }
      }
    }
  }
  /* signed in with an empty local copy: bring their saved biodata back automatically */
  async function restoreForAccount() {
    if (!window.PKAccount || !PKAccount.token() || state.touched || !window.PK || !PK.api) return;
    try { const r = await fetch(PK.api + '/api/biodata/me', { headers: PKAccount.headers() }), j = await r.json(); if (j.found) { state = { ...defaults(), ...j.data, touched: true }; persist(); if (galleryEl && galleryEl.isConnected) window.renderBiodataHome(galleryEl); toast('Your saved biodata is back.'); } } catch (e) { }
  }
  if (window.PKAccount) { PKAccount.onChange(u => { if (u) restoreForAccount(); }); setTimeout(restoreForAccount, 1500); }
  /* first time someone starts typing: ask once; if their local copy was lost but a backup exists, offer it */
  async function cloudAsk(rebuild) {
    if (!window.PK || !PK.api || !PK.consent() || localStorage.getItem(CK)) return;
    localStorage.setItem(CK, 'asked');
    const { S, base } = await PK.ui(); const r = await S.fire({ ...base, title: 'Keep your biodata safe?', showCancelButton: true, confirmButtonText: 'Yes, back it up', cancelButtonText: 'Not now', reverseButtons: false, html: '<div class="pk-left"><p>We can save your biodata automatically, so it is still here after you leave or change phone. You can turn it off in Cloud backup and delete your copy at any time.</p></div>' });
    if (r.isConfirmed) { localStorage.setItem(CK, 'yes'); PK.event('consent', { detail: 'biodata cloud on' }); cloudSend(); }
  }

  /* ---------- gallery ---------- */
  let galleryEl, page = 0, flt = { L: '', T: '', D: '', P: '', G: '' }, catF = {};
  const PER = 20;
  window.renderBiodataHome = function (box) {
    galleryEl = box; box.innerHTML = '';
    const sel = (key, label, opts) => el('label', { className: 'bio-f' }, label + ' ', el('select', { onchange: e => { flt[key] = e.target.value; page = 0; renderGrid(); }, value: flt[key] }, el('option', { value: '', textContent: 'All' }), ...opts.map((o, i) => el('option', { value: String(i), textContent: o, selected: String(i) === flt[key] }))));
    const head = el('div', { className: 'bio-head' }, el('h2', { textContent: 'Matrimonial Biodata Maker' }), el('p', { className: 'muted', textContent: '' + COUNT.toLocaleString('en-IN') + ' ready templates. Pick one, type your details, change colours and fonts, preview, and save as PDF, PNG or JPG. Your details stay in this browser and are never uploaded.' }));
    const tools = el('div', { className: 'bio-tools' }, sel('L', 'Layout', LAYOUTS.map(l => l.n)), sel('T', 'Colour', THEMES.map(t => t.n)), sel('D', 'Decoration', DECORS), sel('P', 'Photo', ['With photo', 'No photo']),
      el('label', { className: 'bio-f' }, 'Go to # ', el('input', { type: 'number', min: 1, max: COUNT, style: 'width:80px', placeholder: '1-' + COUNT, onkeydown: e => { if (e.key === 'Enter' && e.target.value) openEditor(+e.target.value - 1); } })),
      el('button', { type: 'button', className: 'primary', textContent: state.touched ? 'Continue my biodata' : 'Start with template 1', onclick: () => openEditor(+(localStorage.getItem(KEY + '.tpl') || 0)) }));
    const grid = el('div', { className: 'bio-grid', id: 'bio-grid' }), pager = el('div', { className: 'bio-pager', id: 'bio-pager' });
    const CATS = [['All templates', {}], ['Ganesha: full page', { D: '5' }], ['Ganesha: pattern', { D: '6' }], ['Ganesha + corners', { D: '7' }], ['Parchment paper', { D: '8' }], ['Zari border', { D: '9' }], ['Floral corners', { D: '10' }], ['Watercolour pink', { D: '11' }], ['Diamond corners', { D: '12' }], ['Diamond strip', { D: '13' }], ['Classic borders', { D: '0,1,2,3,4' }], ['With photo', { P: '0' }], ['No photo', { P: '1' }]];
    const cats = el('div', { className: 'bio-cats', role: 'tablist' }, ...CATS.map(([n, f], i) => { const on = JSON.stringify(f) === JSON.stringify(catF); let c = 0; const keep = flt; flt = { L: '', T: '', D: '', P: '', G: '', ...f }; c = filtered().length; flt = keep; return el('button', { type: 'button', className: 'bio-cat' + (on ? ' on' : ''), role: 'tab', 'aria-selected': String(on), onclick: () => { catF = f; flt = { L: '', T: '', D: '', P: '', G: '', ...f }; page = 0; box.innerHTML = ''; window.renderBiodataHome(box); } }, n, el('small', { textContent: c + ' templates' })); }));
    box.append(head, cats, tools, grid, pager); renderGrid();
  };
  /* left sidebar: template styles and Ganesha picture groups; each entry filters the gallery */
  const STYLE_CATS = [['All templates', {}], ['Ganesha: full page', { D: '5' }], ['Ganesha: pattern', { D: '6' }], ['Ganesha + corners', { D: '7' }], ['Parchment paper', { D: '8' }], ['Zari border', { D: '9' }], ['Floral corners', { D: '10' }], ['Watercolour pink', { D: '11' }], ['Diamond corners', { D: '12' }], ['Diamond strip', { D: '13' }], ['Classic borders', { D: '0,1,2,3,4' }]];
  /* the same categories as plain data, for the native Android menu */
  const catData = () => { const groups = [{ title: 'Template styles', items: STYLE_CATS.map(([n, f]) => ({ label: n, f })) }, { title: 'Photo', items: [{ label: 'With photo', f: { P: '0' } }, { label: 'No photo', f: { P: '1' } }] }];
    GANESHA.CATS.forEach(c => groups.push({ title: 'Ganesha: ' + c, items: GANESHA.PICS.filter(p => p.cat === c).map(p => ({ label: p.name, f: { G: p.id } })) })); return groups; };
  let nativeCats = [];
  window.pkBioCats = () => { nativeCats = []; const count = f => { const keep = flt; flt = { L: '', T: '', D: '', P: '', G: '', ...f }; const c = filtered().length; flt = keep; return c; };
    return JSON.stringify(catData().map(g => ({ title: g.title, items: g.items.map(it => { nativeCats.push(it.f); return { id: nativeCats.length - 1, label: it.label, count: count(it.f), on: JSON.stringify(it.f) === JSON.stringify(catF) }; }) }))); };
  window.pkBioPick = id => { const f = nativeCats[id]; if (!f) return false; catF = f; flt = { L: '', T: '', D: '', P: '', G: '', ...f }; page = 0; if (galleryEl && galleryEl.isConnected) { galleryEl.innerHTML = ''; window.renderBiodataHome(galleryEl); } window.scrollTo(0, 0); return true; };
  window.bioSidebar = function (nav, after) {
    const count = f => { const keep = flt; flt = { L: '', T: '', D: '', P: '', G: '', ...f }; const c = filtered().length; flt = keep; return c; };
    const apply = f => { catF = f; flt = { L: '', T: '', D: '', P: '', G: '', ...f }; page = 0; if (galleryEl && galleryEl.isConnected) { galleryEl.innerHTML = ''; window.renderBiodataHome(galleryEl); } after && after(); };
    const on = f => JSON.stringify(f) === JSON.stringify(catF);
    const btn = (label, f, sub) => el('button', { type: 'button', className: 'nav-btn bio-side' + (on(f) ? ' on' : ''), onclick: () => apply(f) }, label, el('small', { textContent: String(count(f)) }));
    nav.append(el('h4', { textContent: 'Template styles' }), ...STYLE_CATS.map(([n, f]) => btn(n, f)), el('h4', { textContent: 'Photo' }), btn('With photo', { P: '0' }), btn('No photo', { P: '1' }));
    GANESHA.CATS.forEach(c => { nav.append(el('h4', { textContent: 'Ganesha: ' + c })); GANESHA.PICS.filter(p => p.cat === c).forEach(p => nav.append(btn(p.name, { G: p.id }))); });
  };
  function filtered() { const out = []; for (let i = 0; i < COUNT; i++) { const t = tplOf(i); if ((flt.L === '' || t.L === +flt.L) && (flt.T === '' || t.T === +flt.T) && (flt.D === '' || String(flt.D).split(',').includes(String(t.D))) && (!flt.P || (flt.P === '0') === t.layout.photo) && (!flt.G || (ganMode({ gan: 'auto' }, t) !== 'none' && GANESHA.pickFor({ ganPic: 'auto' }, t) === flt.G))) out.push(i); } return out; }
  let gridIO = null;
  async function renderGrid() {
    const grid = galleryEl.querySelector('#bio-grid'), pager = galleryEl.querySelector('#bio-pager'), list = filtered(), pages = Math.max(1, Math.ceil(list.length / PER)); page = Math.min(page, pages - 1); grid.innerHTML = ''; pager.innerHTML = '';
    const data = state.touched ? state : sample(); if (!data.photo) data.photoShown = '';
    const slice = list.slice(page * PER, page * PER + PER), cards = slice.map(i => { const t = tplOf(i), cv = el('canvas', { width: 300, height: Math.round(300 * PH / PW), className: 'bio-thumb' }), card = el('button', { type: 'button', className: 'bio-card', title: t.name, onclick: () => openEditor(i) }, cv, el('span', { className: 'bio-num', textContent: '#' + (i + 1) }), el('span', { className: 'bio-name', textContent: t.name })); grid.append(card); return [cv, t]; });
    pager.append(el('button', { type: 'button', className: 'ghost', textContent: '← Previous', disabled: page === 0, onclick: () => { page--; renderGrid(); window.scrollTo(0, 0); } }), el('span', { textContent: `Page ${page + 1} of ${pages} · ${list.length} templates` }), el('button', { type: 'button', className: 'ghost', textContent: 'Next →', disabled: page >= pages - 1, onclick: () => { page++; renderGrid(); window.scrollTo(0, 0); } }));
    /* draw a thumbnail only when it is about to scroll into view: 20 full renders at once made phones crawl */
    if (gridIO) gridIO.disconnect();
    const meta = new Map(cards), q = []; let running = false;
    const pump = async () => { if (running) return; running = true; while (q.length) { const cv = q.shift(); if (!cv.isConnected) continue; const [pg] = await renderPages({ ...data, auto: true, photoShown: '' }, meta.get(cv), 300 / PW); cv.getContext('2d').drawImage(pg, 0, 0); await new Promise(r => setTimeout(r, 0)); } running = false; };
    gridIO = new IntersectionObserver(es => { es.forEach(e => { if (e.isIntersecting) { gridIO.unobserve(e.target); q.push(e.target); } }); pump(); }, { rootMargin: '300px' });
    for (const [cv] of cards) gridIO.observe(cv);
  }

  /* ---------- editor ---------- */
  function openEditor(i) {
    window.PK && PK.event('biodata', { detail: 'editor open #' + (i + 1) });
    let tplIndex = i, busy = 0, timer = 0, canvasBox, closed = false, dirty = false; const phone = () => matchMedia('(max-width:820px)').matches; const status = el('span', { className: 'muted', style: 'margin-left:8px' });
    const tplName = el('b', { className: 'bio-tplname' }), numIn = el('input', { type: 'number', min: 1, max: COUNT, value: tplIndex + 1, style: 'width:80px', 'aria-label': 'Template number', onchange: () => go(+numIn.value - 1) });
    const draw = async () => { const my = ++busy; try { if (phone() && body.dataset.pane === 'edit') { dirty = true; return; } dirty = false; const pages = await renderPages(state, tplOf(tplIndex), phone() ? 0.7 : 1); if (my !== busy || closed) return; canvasBox.innerHTML = ''; pages.forEach((c, k) => { c.style.cssText = 'width:100%;height:auto;display:block;margin:0 auto 14px;box-shadow:0 2px 14px rgba(0,0,0,.25);background:#fff'; c.setAttribute('aria-label', 'Biodata preview page ' + (k + 1)); canvasBox.append(c); }); status.textContent = pages.length > 1 ? pages.length + ' pages' : ''; } catch (e) { status.textContent = 'Preview failed: ' + e.message; } };
    const change = (touch = true) => { if (touch) { if (!state.touched) setTimeout(() => cloudAsk(() => { build(); draw(); }), 1500); state.touched = true; } clearTimeout(timer); timer = setTimeout(() => { persist(); draw(); }, phone() ? 260 : 90); };
    const go = n => { tplIndex = Math.max(0, Math.min(COUNT - 1, n | 0)); numIn.value = tplIndex + 1; tplName.textContent = tplOf(tplIndex).name; try { localStorage.setItem(KEY + '.tpl', tplIndex); } catch (e) { } draw(); };
    const field = (label, ctl) => el('label', { className: 'bio-row' }, el('span', { textContent: label }), ctl);
    const inp = (obj, k, type = 'text', extra = {}) => el('input', { type, value: obj[k], ...extra, oninput: e => { obj[k] = type === 'range' || type === 'number' ? +e.target.value : e.target.value; change(); } });
    const chk = (obj, k, label) => el('label', { className: 'bio-chk' }, el('input', { type: 'checkbox', checked: !!obj[k], onchange: e => { obj[k] = e.target.checked; change(); } }), ' ' + label);
    const sel = (obj, k, opts, after) => el('select', { onchange: e => { obj[k] = e.target.value; after ? after() : change(); } }, ...opts.map(([v, n]) => el('option', { value: v, textContent: n, selected: String(obj[k]) === String(v) })));
    const panel = el('div', { className: 'bio-panel' });
    let partTab = 0;
    /* the long form is split into parts: one tab for your name and photo, one for the design, one for each section of the biodata */
    function tabify() {
      const k = [...panel.children], secN = state.sections.length, groups = [['Name & photo', [k[0], k[3]]], ['Design', [k[1], k[2]]]];
      state.sections.forEach((s, i) => groups.push([s.title || 'Part ' + (i + 1), [k[4 + i]]]));
      groups.push(['Add part', [k[k.length - 1]]]);
      partTab = Math.min(partTab, groups.length - 1);
      const bar = el('div', { className: 'bio-tabs', role: 'tablist' }, ...groups.map(([n], i) => el('button', { type: 'button', className: 'bio-tab' + (i === partTab ? ' on' : ''), role: 'tab', 'aria-selected': String(i === partTab), textContent: n, onclick: () => { partTab = i; build(); } })));
      const foot = el('div', { className: 'bio-row' }, partTab > 0 ? el('button', { type: 'button', className: 'ghost', textContent: '← Back', onclick: () => { partTab--; build(); } }) : '', partTab < groups.length - 1 ? el('button', { type: 'button', className: 'btn', textContent: 'Next part →', onclick: () => { partTab++; build(); } }) : '');
      panel.innerHTML = ''; panel.append(bar, ...groups[partTab][1].filter(Boolean).map(n => { if (n.tagName === 'DETAILS') n.open = true; return n; }), foot);
    }
    function build() {
      panel.innerHTML = '';
      const tp = el('details', { open: true }, el('summary', { textContent: 'Design' }),
        field('Language of labels', sel(state, 'lang', [['en', 'English'], ['hi', 'हिन्दी (Hindi)']])), field('Heading', inp(state, 'title')), field('Blessing line', sel(state, 'invoke', INVOKE, () => { build(); change(); })), state.invoke === 'custom' ? field('Your blessing line', inp(state, 'invokeText')) : '',
        field('Main colour', el('span', {}, inp(state, 'pri', 'color', { value: state.pri || tplOf(tplIndex).theme.pri }), ' ', el('button', { type: 'button', className: 'linkbtn', textContent: 'Use template colours', onclick: () => { state.pri = ''; state.acc = ''; build(); change(); } }))), field('Accent colour', inp(state, 'acc', 'color', { value: state.acc || tplOf(tplIndex).theme.acc })),
        field('Lord Ganesha picture', sel(state, 'gan', [['auto', 'Follow the template'], ['none', 'None'], ['full', 'Big picture on the whole page'], ['tile', 'Repeating pattern']])), field('Ganesha picture', sel(state, 'ganPic', [['auto', 'Follow the template'], ...GANESHA.PICS.map(p => [p.id, p.cat + ': ' + p.name])])), field('Font', sel(state, 'font', [['auto', 'Template default'], ...FONTS.map((f, k) => [String(k), f[0]])])), chk(state, 'auto', 'Fit everything on one page automatically'), field('Text size', inp(state, 'fontScale', 'range', { min: 60, max: 130 })), chk(state, 'hideEmpty', 'Hide rows I leave empty'));
      const mo = el('details', {}, el('summary', { textContent: 'More design options' }),
        field('Section heading style', sel(state, 'secStyle', [['auto', 'Template default'], ['bar', 'Coloured bar'], ['underline', 'Underline'], ['card', 'Soft card'], ['pill', 'Pill'], ['accent', 'Accent mark']])),
        field('Columns', sel(state, 'cols', [['auto', 'Template default'], ['1', 'One column'], ['2', 'Two columns']])),
        field('Border and corners', sel(state, 'border', [['auto', 'Template default'], ['0', 'Plain'], ['1', 'Thin border'], ['2', 'Double border'], ['3', 'Corner ornaments'], ['4', 'Wave ribbons'], ['8', 'Parchment paper'], ['9', 'Zari border'], ['10', 'Floral corners'], ['11', 'Watercolour pink'], ['12', 'Diamond corners'], ['13', 'Diamond strip']])),
        field('Paper colour', el('span', {}, inp(state, 'paper', 'color', { value: state.paper || tplOf(tplIndex).theme.bg }), ' ', el('button', { type: 'button', className: 'linkbtn', textContent: 'Reset', onclick: () => { state.paper = ''; state.ink = ''; build(); change(); } }))),
        field('Text colour', inp(state, 'ink', 'color', { value: state.ink || tplOf(tplIndex).theme.ink })),
        field('Ganesha picture strength', inp(state, 'gOp', 'range', { min: 3, max: 45, step: 0.5 })),
        chk(state, 'partPages', 'Start each part (section) on its own page'),
        field('Line spacing', inp(state, 'lh', 'range', { min: 80, max: 150 })),
        field('Label column width', inp(state, 'lw', 'range', { min: 25, max: 60 })));
      const ph = el('details', { open: true }, el('summary', { textContent: 'Photo' }),
        el('div', { className: 'bio-row' }, el('input', { type: 'file', accept: 'image/*,.heic', onchange: async e => { const f = e.target.files[0]; if (!f) return; status.textContent = 'Loading photo…'; try { state.photo = await downscale(f); await refreshPhoto(); } catch (err) { toast('Could not open that photo'); } status.textContent = ''; change(); } }), el('button', { type: 'button', className: 'btn ghost', textContent: 'Take photo', onclick: async e => { const row = e.currentTarget.parentNode, f = await PKCamera.open({ guide: true, title: 'Biodata photo' }); if (!f) return; const inp = row.querySelector('input[type=file]'), dt = new DataTransfer(); dt.items.add(f); inp.files = dt.files; inp.dispatchEvent(new Event('change')); } }), state.photo ? el('button', { type: 'button', className: 'linkbtn', textContent: 'Remove photo', onclick: () => { state.photo = ''; state.photoShown = ''; build(); change(); } }) : ''),
        field('Shape', sel(state.photoCfg, 'shape', [['auto', 'Template default'], ['rect', 'Rectangle'], ['rounded', 'Rounded'], ['oval', 'Oval'], ['circle', 'Circle'], ['arch', 'Arch']])), field('Zoom', inp(state.photoCfg, 'zoom', 'range', { min: 100, max: 300 })), field('Move left / right', inp(state.photoCfg, 'x', 'range', { min: -50, max: 50 })), field('Move up / down', inp(state.photoCfg, 'y', 'range', { min: -50, max: 50 })),
        chk(state.photoCfg, 'bgOn', 'Replace the photo background (on this device)'), state.photoCfg.bgOn ? field('Background', el('span', {}, sel(state.photoCfg, 'bgc', BG_COLOURS.filter(c => c[0] !== 'custom'), async () => { status.textContent = 'Updating photo…'; await refreshPhoto(); status.textContent = ''; change(); }))) : '');
      const phCheck = ph.querySelector('input[type=checkbox]'); if (phCheck) phCheck.onchange = async e => { state.photoCfg.bgOn = e.target.checked; status.textContent = 'Updating photo…'; try { await refreshPhoto(); } catch (er) { toast('Could not change the background'); } status.textContent = ''; build(); change(); };
      const nm = el('details', { open: true }, el('summary', { textContent: 'Your name' }), field('Full name', inp(state, 'name')));
      panel.append(nm, tp, mo, ph);
      state.sections.forEach((s, si) => {
        const d = el('details', { open: si < 2 }, el('summary', {}, el('span', { textContent: s.title || 'Section' })));
        const head = el('div', { className: 'bio-row' }, chk(s, 'show', 'Show'), inp(s, 'title', 'text', { 'aria-label': 'Section title' }), el('button', { type: 'button', className: 'linkbtn', textContent: '↑', title: 'Move up', onclick: () => { if (si) { [state.sections[si - 1], state.sections[si]] = [state.sections[si], state.sections[si - 1]]; build(); change(); } } }), el('button', { type: 'button', className: 'linkbtn', textContent: '↓', title: 'Move down', onclick: () => { if (si < state.sections.length - 1) { [state.sections[si + 1], state.sections[si]] = [state.sections[si], state.sections[si + 1]]; build(); change(); } } }), el('button', { type: 'button', className: 'linkbtn', textContent: 'Delete', onclick: () => { if (confirm('Delete this section?')) { state.sections.splice(si, 1); build(); change(); } } }));
        d.append(head);
        s.rows.forEach((r, ri) => { d.append(s.text ? el('div', { className: 'bio-row' }, el('textarea', { rows: 4, value: r.v, 'aria-label': s.title, oninput: e => { r.v = e.target.value; change(); } })) : el('div', { className: 'bio-row two' }, inp(r, 'l', 'text', { 'aria-label': 'Label' }), inp(r, 'v', 'text', { 'aria-label': 'Value for ' + r.l, placeholder: r.l }), el('button', { type: 'button', className: 'linkbtn', textContent: '×', title: 'Remove row', onclick: () => { s.rows.splice(ri, 1); build(); change(); } }))); });
        if (!s.text) d.append(el('button', { type: 'button', className: 'linkbtn', textContent: '+ Add a row', onclick: () => { s.rows.push({ l: 'New detail', v: '' }); build(); change(); } }));
        panel.append(d);
      });
      panel.append(el('div', { className: 'bio-row' }, el('button', { type: 'button', className: 'ghost', textContent: '+ Add a section', onclick: () => { state.sections.push({ id: 's' + Date.now(), title: 'New section', show: true, rows: [{ l: 'Detail', v: '' }] }); build(); change(); } })));
      tabify();
    }
    /* every filled input, one per line, grouped by section: for plain-text and Word saves */
    const lineData = () => { const out = []; out.push({ h: state.name || 'Biodata' }); if (state.title) out.push({ sub: tr(state, state.title) }); for (const sec of state.sections.filter(q => q.show)) { const rows = sec.rows.filter(r => String(r.v).trim()); if (!rows.length) continue; out.push({ h2: tr(state, sec.title) }); for (const r of rows) out.push(sec.text || !String(r.l).trim() ? { line: String(r.v).trim() } : { l: tr(state, r.l), v: String(r.v).trim() }); } return out; };
    const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const buildTxt = () => lineData().map(o => o.h ? o.h.toUpperCase() + '\n' + '='.repeat(Math.max(8, o.h.length)) : o.sub ? o.sub + '\n' : o.h2 ? '\n' + o.h2 + '\n' + '-'.repeat(o.h2.length) : o.line ? o.line : o.l + ': ' + o.v.replace(/\n/g, ' / ')).join('\n') + '\n';
    const buildDocx = async () => {
      const p = (t, o = {}) => `<w:p><w:pPr><w:spacing w:after="${o.after == null ? 80 : o.after}"/>${o.c ? '<w:jc w:val="center"/>' : ''}</w:pPr><w:r><w:rPr>${o.b ? '<w:b/>' : ''}${o.sz ? `<w:sz w:val="${o.sz}"/>` : ''}${o.col ? `<w:color w:val="${o.col}"/>` : ''}</w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r></w:p>`;
      const th = tplOf(tplIndex).theme, pri = (state.pri || th.pri).replace('#', '');
      const body = lineData().map(o => o.h ? p(o.h, { b: 1, sz: 44, col: pri, c: 1, after: 60 }) : o.sub ? p(o.sub, { c: 1, sz: 26, after: 240 }) : o.h2 ? p(o.h2, { b: 1, sz: 30, col: pri, after: 100 }) : o.line ? p(o.line) : `<w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="3200"/></w:tabs><w:spacing w:after="80"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">${esc(o.l)}</w:t></w:r><w:r><w:tab/><w:t xml:space="preserve">: ${esc(o.v.split('\n')[0])}</w:t></w:r>${o.v.split('\n').slice(1).map(z => `<w:r><w:br/><w:tab/><w:t xml:space="preserve">  ${esc(z)}</w:t></w:r>`).join('')}</w:p>`).join('');
      const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1000" w:right="1100" w:bottom="1000" w:left="1100"/></w:sectPr></w:body></w:document>`;
      const T = t => new Blob([t], { type: 'text/xml' });
      const zip = await Lib.makeZip([{ name: '[Content_Types].xml', blob: T('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>') }, { name: '_rels/.rels', blob: T('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>') }, { name: 'word/document.xml', blob: T(doc) }]);
      return new Blob([zip], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    };
    const exportAs = async kind => { window.PK && PK.event('save', { detail: 'biodata ' + kind }); status.textContent = 'Preparing…'; let res = { ok: false }; await PKBusy.start('Preparing your biodata', 'Drawing every page in high quality…'); try { const pages = await renderPages(state, tplOf(tplIndex), 2), base = (state.name || 'biodata').trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '_') || 'biodata';
        if (kind === 'txt') res = await download(new Blob([buildTxt()], { type: 'text/plain' }), base + '_biodata.txt');
        else if (kind === 'docx') res = await download(await buildDocx(), base + '_biodata.docx');
        else if (kind === 'pdf') { const jp = []; for (const c of pages) { const b = await blobOf(c, 'image/jpeg', .93); jp.push({ jpeg: new Uint8Array(await b.arrayBuffer()), w: c.width, h: c.height, pw: 595.28, ph: 841.89, x: 0, y: 0, dw: 595.28, dh: 841.89 }); } res = await download(Lib.buildPdf(jp), base + '_biodata.pdf'); }
        else { const type = kind === 'png' ? 'image/png' : 'image/jpeg', ext = kind === 'png' ? 'png' : 'jpg', blobs = []; for (const c of pages) blobs.push(await blobOf(c, type, .95)); if (blobs.length === 1) res = await download(blobs[0], `${base}_biodata.${ext}`); else res = await download(await Lib.makeZip(blobs.map((b, k) => ({ name: `${base}_biodata_page${k + 1}.${ext}`, blob: b }))), base + '_biodata.zip'); }
        status.textContent = res.ok ? 'Saved to ' + res.where : res.canceled ? 'Not saved' : 'Could not save'; } catch (e) { status.textContent = 'Could not save: ' + e.message; PKNotify.fail('Could not prepare the biodata', e.message, { help: PKNotify.explain(e.message) }); } finally { PKBusy.end(); } };
    const actions = [
      el('button', { type: 'button', className: 'btn ghost', textContent: 'Save data file', title: 'Download your details as a file you can load again later', onclick: () => download(new Blob([JSON.stringify({ ...state, photoShown: '', tpl: tplIndex })], { type: 'application/json' }), 'biodata_data.json') }),
      el('label', { className: 'btn ghost', style: 'cursor:pointer' }, 'Load data file', el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async e => { const f = e.target.files[0]; if (!f) return; try { const j = JSON.parse(await f.text()); if (!j.sections) throw 0; state = { ...defaults(), ...j, touched: true }; if (j.tpl != null) go(j.tpl); await refreshPhoto(); persist(); build(); draw(); } catch (er) { toast('That is not a biodata data file'); } } })),
      el('button', { type: 'button', className: 'btn ghost', textContent: 'Cloud backup', title: 'Save your biodata automatically so it is never lost', onclick: () => cloudMenu(() => { build(); draw(); }) }),
      el('button', { type: 'button', className: 'btn ghost', textContent: 'Start over', onclick: () => { if (confirm('Clear everything you typed?')) { state = defaults(); persist(); build(); draw(); } } }),
      el('button', { type: 'button', className: 'btn ghost', textContent: 'Save JPG', onclick: () => exportAs('jpg') }), el('button', { type: 'button', className: 'btn ghost', textContent: 'Save Word', title: 'Every filled detail on its own line', onclick: () => exportAs('docx') }), el('button', { type: 'button', className: 'btn ghost', textContent: 'Save text', title: 'Every filled detail on its own line', onclick: () => exportAs('txt') }), el('button', { type: 'button', className: 'btn ghost', textContent: 'Save PNG', onclick: () => exportAs('png') }), el('button', { type: 'button', className: 'btn', textContent: 'Save PDF', onclick: () => exportAs('pdf') })];
    canvasBox = el('div', { className: 'bio-preview', 'aria-live': 'polite' });
    const nav = el('div', { className: 'bio-nav' }, el('button', { type: 'button', className: 'ghost', textContent: '←', 'aria-label': 'Previous template', onclick: () => go(tplIndex - 1) }), numIn, el('span', { textContent: '/ ' + COUNT }), el('button', { type: 'button', className: 'ghost', textContent: '→', 'aria-label': 'Next template', onclick: () => go(tplIndex + 1) }), tplName, status);
    const body = el('div', { className: 'bio-edit' }, el('div', { className: 'bio-left' }, nav, panel), canvasBox); body.dataset.pane = 'edit';
    /* phones: one pane at a time, so the form gets the whole screen */
    /* bottom action bar with icons: Edit, Preview, Add part, Save, Done */
    const ic = d => { const n = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); n.setAttribute('viewBox', '0 0 24 24'); n.setAttribute('width', '22'); n.setAttribute('height', '22'); n.setAttribute('fill', 'none'); n.setAttribute('stroke', 'currentColor'); n.setAttribute('stroke-width', '2'); n.setAttribute('stroke-linecap', 'round'); n.setAttribute('stroke-linejoin', 'round'); const pa = document.createElementNS('http://www.w3.org/2000/svg', 'path'); pa.setAttribute('d', d); n.append(pa); return n; };
    const ICONS = { edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z', prev: 'M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12zM12 9a3 3 0 100 6 3 3 0 000-6z', add: 'M12 5v14M5 12h14', save: 'M12 3v12M7 10l5 5 5-5M5 21h14', done: 'M5 12l5 5 9-10' };
    const sheet = el('div', { className: 'bio-sheet', hidden: true }, ...[['jpg', 'Save as JPG'], ['png', 'Save as PNG'], ['pdf', 'Save as PDF'], ['docx', 'Save as Word (line by line)'], ['txt', 'Save as text (line by line)']].map(([k, n]) => el('button', { type: 'button', textContent: n, onclick: () => { sheet.hidden = true; exportAs(k); } })));
    const setPane = k => { body.dataset.pane = k; seg.querySelectorAll('[data-pane]').forEach(b => b.classList.toggle('on', b.dataset.pane === k)); if (k === 'prev') draw(); window.scrollTo(0, 0); };
    const abtn = (key, label, onclick) => { const b = el('button', { type: 'button', className: 'bio-segb', 'aria-label': label, onclick }, ic(ICONS[key]), el('span', { textContent: label })); if (key === 'edit' || key === 'prev') { b.dataset.pane = key; b.setAttribute('role', 'tab'); if (key === 'edit') b.classList.add('on'); } return b; };
    const seg = el('div', { className: 'bio-seg', role: 'tablist' }, sheet,
      abtn('edit', 'Edit', () => setPane('edit')), abtn('prev', 'Preview', () => setPane('prev')),
      abtn('add', 'Add part', () => { partTab = state.sections.length + 2; build(); setPane('edit'); }),
      abtn('save', 'Save', () => { sheet.hidden = !sheet.hidden; }),
      abtn('done', 'Done', () => { persist(); m.close(); }));
    body.prepend(seg);
    const m = Modal.open({ title: 'Biodata editor', sub: 'Changes appear in the preview straight away and are kept in this browser.', body, full: true, onClose: () => { closed = true; persist(); if (galleryEl && galleryEl.isConnected) renderGrid(); }, actions });
    /* phones: file actions live behind one "..." button so the header is a single slim row */
    const head = m.el.querySelector('.pk-head');
    if (head) { const more = el('button', { type: 'button', className: 'pk-more', textContent: '\u22EF', title: 'Save, backup and more', 'aria-label': 'Save, backup and more', onclick: () => head.classList.toggle('show-acts') }); head.querySelector('.pk-x').before(more); }
    build(); go(tplIndex);
    window.__bio = { state: () => state, go, draw, build, exportAs };
  }
  window.BIO = { COUNT, tplOf, renderPages, defaults, sample, get state() { return state; }, set state(v) { state = v; }, THEMES, LAYOUTS };
})();
