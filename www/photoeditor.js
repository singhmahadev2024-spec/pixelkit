/* Photo editor: crop, rotate, flip, brightness/contrast/colour, filters, text, drawing, frame and resize.
   PKEdit.open(file) -> Promise<File | null>. Everything runs on this device. */
(function () {
  'use strict';
  const h = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const mk = (w, hh) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(hh)); return c; };
  const clone = c => { const o = mk(c.width, c.height); o.getContext('2d').drawImage(c, 0, 0); return o; };
  const css = `
.pe{position:fixed;left:0;top:0;width:100%;height:100vh;height:100dvh;z-index:99980;background:#14110d;color:#f4efe6;display:flex;flex-direction:column;font:500 14px system-ui,sans-serif}
.pe button{font:inherit;color:inherit}
.pe-top{display:flex;gap:6px;align-items:center;padding:8px calc(8px + env(safe-area-inset-right)) 8px calc(8px + env(safe-area-inset-left));padding-top:calc(8px + env(safe-area-inset-top));background:#1d1914}
.pe-top b{flex:1;text-align:center;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.pe-bt{min-height:44px;min-width:44px;padding:0 12px;border:1px solid #4a4237;border-radius:10px;background:#2a251e}
.pe-bt[disabled]{opacity:.35}.pe-pri{background:#d9691a;border-color:#d9691a;color:#fff;font-weight:700}
.pe-stage{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:8px;position:relative;touch-action:none;overflow:hidden}
.pe-wrap{position:relative;line-height:0;max-width:100%;max-height:100%}
.pe-wrap canvas{display:block;background:repeating-conic-gradient(#3a342b 0 25%,#2b2620 0 50%) 0 0/16px 16px;touch-action:none}
.pe-crop{position:absolute;border:2px solid #fff;box-shadow:0 0 0 9999px rgba(0,0,0,.55);touch-action:none}
.pe-crop i{position:absolute;width:30px;height:30px;background:#d9691a;border:2px solid #fff;border-radius:50%;margin:-15px 0 0 -15px;touch-action:none}
.pe-panel{background:#1d1914;padding:8px 10px;display:grid;gap:8px;overflow:auto;flex:none;align-content:start}
.pe-tabs{flex:none}.pe-top{flex:none}
.pe-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.pe-row label{display:grid;grid-template-columns:96px 1fr 42px;gap:8px;align-items:center;width:100%}
.pe-row input[type=range]{width:100%;min-height:32px}.pe-row input[type=text],.pe-row input[type=number]{min-height:44px;border-radius:10px;border:1px solid #4a4237;background:#2a251e;color:#fff;padding:0 10px;flex:1;min-width:0}
.pe-row input[type=color]{width:48px;height:44px;border:0;background:none;padding:0}
.pe-chip{min-height:44px;padding:0 14px;border:1px solid #4a4237;border-radius:22px;background:#2a251e}
.pe-chip.on{background:#d9691a;border-color:#d9691a;color:#fff}
.pe-tabs{display:flex;overflow-x:auto;background:#241f19;padding:0 4px calc(4px + env(safe-area-inset-bottom));gap:2px;scrollbar-width:none}
.pe-tabs button{flex:0 0 auto;min-height:48px;padding:0 14px;border:0;background:none;border-bottom:3px solid transparent;color:#cfc6b6}
.pe-tabs button.on{color:#fff;border-bottom-color:#d9691a;font-weight:700}
.pe-hint{font-size:12px;opacity:.75}
.pe-grab{flex:none;height:26px;display:flex;align-items:center;justify-content:center;background:#1d1914;border-radius:16px 16px 0 0;touch-action:none;cursor:ns-resize;margin-top:-8px;position:relative;z-index:2}
.pe-grab i{display:block;width:44px;height:5px;border-radius:3px;background:#6d6354}
.pe-panel.shut{padding-top:0;padding-bottom:0;overflow:hidden}
.pe-panel .pe-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.pe-panel .pe-row>input[type=text],.pe-panel .pe-row>label{grid-column:1/-1}
.pe-panel>.pe-bt,.pe-panel>.pe-strip{width:100%}
.pe-panel .pe-row.pe-sw{display:flex;gap:10px;flex-wrap:wrap}
@media (max-width:420px){.pe-top b{visibility:hidden}}
.pe-bt,.pe-chip,.pe-tabs button{display:inline-flex;align-items:center;justify-content:center;gap:6px;touch-action:manipulation}
.pe-tabs{padding-bottom:calc(10px + env(safe-area-inset-bottom))!important;display:grid!important;grid-template-columns:repeat(9,minmax(0,1fr));overflow:visible}.pe-tabs button{min-width:0;flex-direction:column;gap:2px;font-size:9.5px;padding:4px 0;white-space:nowrap}.pe-tabs button svg{width:20px;height:20px}
.pe-th{display:flex;flex-direction:column;align-items:center;gap:4px;font-size:11.5px;background:none;border:0;padding:0}.pe-th canvas{width:64px;height:64px;border-radius:10px;border:2px solid transparent;object-fit:cover}.pe-th.on canvas{border-color:#d9691a}
.pe-strip{display:flex;gap:10px;overflow-x:auto;padding:2px 0 4px;width:100%}
.pe-cmp{position:absolute;right:12px;bottom:12px;z-index:3;border-radius:22px;background:rgba(20,17,13,.8)}
.pe-save{display:none}
`;
  const IC = {
    crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14"/>',
    rotate: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5"/>',
    adjust: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    filters: '<circle cx="9" cy="9" r="6"/><circle cx="15" cy="15" r="6"/>',
    text: '<path d="M4 7V4h16v3M9 20h6M12 4v16"/>',
    draw: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    border: '<rect x="3" y="3" width="18" height="18" rx="2"/><rect x="8" y="8" width="8" height="8"/>',
    bg: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 15l5-5 4 4 3-3 6 6"/>',
    resize: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
    left: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5"/>',
    flipH: '<path d="M12 3v18M16 7l5 5-5 5ZM8 7l-5 5 5 5Z"/>',
    flipV: '<path d="M3 12h18M7 8l5-5 5 5ZM7 16l5 5 5-5Z"/>',
    wand: '<path d="m15 4 1 2 2 1-2 1-1 2-1-2-2-1 2-1ZM5 19 17 7l-2-2L3 17ZM18 14l.7 1.3L20 16l-1.3.7L18 18l-.7-1.3L16 16l1.3-.7Z"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    sharp: '<path d="M12 3 3 21h18Z"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15"/>'
  };
  const ico = (k, sz = 22) => { const w = document.createElement('span'); w.innerHTML = '<svg width="' + sz + '" height="' + sz + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IC[k] || '') + '</svg>'; w.style.cssText = 'display:inline-flex'; return w; };
  const withIcon = (b, k, label, stack) => { b.textContent = ''; b.append(ico(k, stack ? 22 : 20)); if (label) { const l = document.createElement('span'); l.textContent = label; b.append(l); } if (stack) b.style.cssText += ';flex-direction:column;gap:2px;font-size:11.5px'; return b; };
  let styled = false;
  const FILTERS = [['Original', ''], ['Vivid', 'saturate(1.5) contrast(1.08)'], ['Black & white', 'grayscale(1) contrast(1.1)'], ['Sepia', 'sepia(.85)'], ['Cool', 'hue-rotate(-12deg) saturate(1.15) brightness(1.03)'], ['Warm', 'sepia(.3) saturate(1.3) hue-rotate(-8deg)'], ['Fade', 'contrast(.85) brightness(1.12) saturate(.85)'], ['Dramatic', 'contrast(1.35) saturate(1.15) brightness(.92)'], ['Invert', 'invert(1)']];
  const RATIOS = [['Free', 0], ['1:1', 1], ['4:5', 4 / 5], ['3:4', 3 / 4], ['4:3', 4 / 3], ['16:9', 16 / 9], ['35×45 mm', 35 / 45], ['2×2 in', 1]];

  async function toCanvas(file) {
    let bmp; try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { bmp = await createImageBitmap(file); }
    const cap = 3000, sc = Math.min(1, cap / Math.max(bmp.width, bmp.height)), c = mk(bmp.width * sc, bmp.height * sc), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, c.width, c.height); bmp.close && bmp.close(); return c;
  }

  async function open(file) {
    if (!styled) { const s = document.createElement('style'); s.textContent = css; document.head.append(s); styled = true; }
    const hasBusy = window.PKBusy; if (hasBusy) await PKBusy.start('Opening photo', file.name);
    let cur; try { cur = await toCanvas(file); } catch (e) { if (hasBusy) PKBusy.end(); window.PKNotify && PKNotify.fail('Could not open the photo', e.message); return null; } finally { }
    if (hasBusy) PKBusy.end();
    const undo = [], redo = [], adj = { b: 100, c: 100, s: 100 }; let filter = '', tab = 'crop', ratio = 0, crop = null, drawCol = '#ff3b30', drawSize = 6, textOpts = { t: 'Text', col: '#ffffff', size: 8, bg: false };
    try { window.PKNative && PKNative.fullscreen && PKNative.fullscreen(true); } catch (e) { }
    return new Promise(res0 => {
      const res = r => { try { window.PKNative && PKNative.fullscreen && PKNative.fullscreen(false); } catch (e) { } res0(r); };
      const root = h('div', 'pe'); root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Photo editor');
      const top = h('div', 'pe-top'), cancel = h('button', 'pe-bt', 'Cancel'), un = h('button', 'pe-bt', 'Undo'), re = h('button', 'pe-bt', 'Redo'), done = h('button', 'pe-bt pe-pri', 'Done');
      [cancel, un, re, done].forEach(b => b.type = 'button'); withIcon(cancel, 'close', ''); cancel.setAttribute('aria-label', 'Cancel'); withIcon(un, 'undo', ''); un.setAttribute('aria-label', 'Undo'); withIcon(re, 'redo', ''); re.setAttribute('aria-label', 'Redo'); withIcon(done, 'check', 'Done'); const cmp = h('button', 'pe-bt', ''); cmp.type = 'button'; withIcon(cmp, 'eye', ''); cmp.setAttribute('aria-label', 'Hold to see the original'); top.append(cancel, un, re, h('b', '', 'Edit photo'), cmp, done);
      const stage = h('div', 'pe-stage'), wrap = h('div', 'pe-wrap'), view = mk(10, 10); wrap.append(view); stage.append(wrap);
      const orig = clone(cur); let peek = false;
      const hold = on => { peek = on; if (on) { const sv = cur; cur = orig; paint(); cur = sv; } else paint(); };
      cmp.onpointerdown = e => { e.preventDefault(); hold(true); }; cmp.onpointerup = cmp.onpointerleave = cmp.onpointercancel = () => { if (peek) hold(false); };
      const panel = h('div', 'pe-panel'), tabsEl = h('div', 'pe-tabs');
      /* the tool sheet: drag the handle up for a tall vertical list, down to hide it and see the whole photo */
      const grab = h('div', 'pe-grab'); grab.append(h('i')); grab.setAttribute('role', 'separator'); grab.setAttribute('aria-label', 'Drag to resize the tools');
      const SNAPS = [0, .34, .62]; let snap = 1;
      const setSheet = (frac, anim) => { panel.style.transition = anim ? 'height .18s' : 'none'; panel.style.height = Math.round(root.clientHeight * frac) + 'px'; panel.classList.toggle('shut', frac < .05); grab.dataset.open = frac < .05 ? '0' : '1'; };
      let gy = 0, gh = 0, gd = false;
      grab.onpointerdown = e => { gd = true; gy = e.clientY; gh = panel.getBoundingClientRect().height; grab.setPointerCapture(e.pointerId); e.preventDefault(); };
      grab.onpointermove = e => { if (!gd) return; const f = Math.max(0, Math.min(.72, (gh + gy - e.clientY) / root.clientHeight)); setSheet(f, false); paintSoon(); };
      grab.onpointerup = grab.onpointercancel = e => { if (!gd) return; gd = false; const f = panel.getBoundingClientRect().height / root.clientHeight; snap = SNAPS.reduce((b, v, i) => Math.abs(v - f) < Math.abs(SNAPS[b] - f) ? i : b, 0); if (Math.abs(e.clientY - gy) < 6) snap = snap === 0 ? 1 : snap === 1 ? 2 : 1; setSheet(SNAPS[snap], true); setTimeout(paint, 200); };
      const fitVV = () => { const v = window.visualViewport; if (!v) return; root.style.height = v.height + 'px'; root.style.top = v.offsetTop + 'px'; if (window.__peRepaint) window.__peRepaint(); };
      if (window.visualViewport) { visualViewport.addEventListener('resize', fitVV); visualViewport.addEventListener('scroll', fitVV); }
      root.append(top, stage, grab, panel, tabsEl); document.body.append(root); fitVV(); setSheet(SNAPS[snap], false);
      const vx = view.getContext('2d');

      const push = () => { undo.push(clone(cur)); if (undo.length > 6) undo.shift(); redo.length = 0; sync(); };
      const sync = () => { un.disabled = !undo.length; re.disabled = !redo.length; };
      un.onclick = () => { if (!undo.length) return; redo.push(clone(cur)); cur = undo.pop(); crop = null; paint(); panelFor(); sync(); };
      re.onclick = () => { if (!redo.length) return; undo.push(clone(cur)); cur = redo.pop(); crop = null; paint(); panelFor(); sync(); };
      const filt = () => `brightness(${adj.b}%) contrast(${adj.c}%) saturate(${adj.s}%) ${filter}`.trim();
      let raf = 0; const paintSoon = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; paint(); }); }; window.__peRepaint = paintSoon;
      function paint() {
        const max = 1100, sc = Math.min(1, max / Math.max(cur.width, cur.height));
        view.width = Math.round(cur.width * sc); view.height = Math.round(cur.height * sc);
        const aw = Math.max(50, stage.clientWidth - 16), ah = Math.max(50, stage.clientHeight - 16), fit = Math.min(aw / view.width, ah / view.height);
        view.style.width = Math.round(view.width * fit) + 'px'; view.style.height = Math.round(view.height * fit) + 'px';
        vx.filter = tab === 'adjust' || tab === 'filters' ? filt() : 'none'; vx.drawImage(cur, 0, 0, view.width, view.height); vx.filter = 'none';
        drawCrop();
      }
      function bake(fn) { push(); const o = mk(cur.width, cur.height), x = o.getContext('2d'); x.save(); fn(x, o); x.restore(); x.setTransform(1, 0, 0, 1, 0, 0); cur = o; }
      function bakeFilter() {
        const f = filt(); if (f === 'brightness(100%) contrast(100%) saturate(100%)') return;
        bake(x => { x.filter = f; x.drawImage(cur, 0, 0); x.filter = 'none'; }); adj.b = adj.c = adj.s = 100; filter = '';
      }
      const done_ = r => { if (window.visualViewport) { visualViewport.removeEventListener('resize', fitVV); visualViewport.removeEventListener('scroll', fitVV); } root.remove(); res(r); };
      cancel.onclick = () => done_(null);
      done.onclick = async () => {
        bakeFilter(); const blob = await new Promise(r => cur.toBlob(r, 'image/jpeg', .95));
        const base = file.name.replace(/\.[^.]+$/, '').replace(/_edited$/, '');
        done_(new File([blob], base + '_edited.jpg', { type: 'image/jpeg' }));
      };

      /* ----- crop box ----- */
      let box = null;
      function drawCrop() {
        if (box) { box.remove(); box = null; }
        if (tab !== 'crop') return;
        const w = view.clientWidth || view.width, hh = view.clientHeight || view.height;
        if (!crop) { crop = { x: .08, y: .08, w: .84, h: .84 }; if (ratio) fitRatio(); }
        box = h('div', 'pe-crop'); wrap.append(box); layoutBox();
        const hs = [['nw', 0, 0], ['ne', 1, 0], ['sw', 0, 1], ['se', 1, 1]];
        hs.forEach(([k, fx, fy]) => { const i = h('i'); i.style.left = fx * 100 + '%'; i.style.top = fy * 100 + '%'; i.dataset.k = k; box.append(i); });
        let drag = null;
        box.onpointerdown = e => { const k = e.target.dataset && e.target.dataset.k || 'mv'; drag = { k, x: e.clientX, y: e.clientY, c: { ...crop } }; box.setPointerCapture(e.pointerId); e.preventDefault(); };
        box.onpointermove = e => {
          if (!drag) return; const W = view.clientWidth, H = view.clientHeight, dx = (e.clientX - drag.x) / W, dy = (e.clientY - drag.y) / H, c = { ...drag.c };
          if (drag.k === 'mv') { c.x = Math.min(1 - c.w, Math.max(0, c.x + dx)); c.y = Math.min(1 - c.h, Math.max(0, c.y + dy)); }
          else {
            let x1 = c.x, y1 = c.y, x2 = c.x + c.w, y2 = c.y + c.h;
            if (drag.k.includes('w')) x1 = Math.min(x2 - .05, Math.max(0, x1 + dx)); else x2 = Math.max(x1 + .05, Math.min(1, x2 + dx));
            if (drag.k.includes('n')) y1 = Math.min(y2 - .05, Math.max(0, y1 + dy)); else y2 = Math.max(y1 + .05, Math.min(1, y2 + dy));
            c.x = x1; c.y = y1; c.w = x2 - x1; c.h = y2 - y1;
            if (ratio) { const pr = ratio * H / W; /* width/height in view fractions */ const nh = c.w / pr; if (drag.k.includes('n')) c.y = y2 - nh; c.h = nh; if (c.y < 0 || c.y + c.h > 1) return; }
          }
          crop = c; layoutBox();
        };
        box.onpointerup = box.onpointercancel = () => { drag = null; };
      }
      function layoutBox() { if (!box) return; box.style.left = crop.x * 100 + '%'; box.style.top = crop.y * 100 + '%'; box.style.width = crop.w * 100 + '%'; box.style.height = crop.h * 100 + '%'; }
      function fitRatio() {
        const W = view.clientWidth || view.width, H = view.clientHeight || view.height, pr = ratio * H / W;
        let w = crop.w, hh = w / pr; if (hh > .92) { hh = .92; w = hh * pr; } crop.w = w; crop.h = hh; crop.x = (1 - w) / 2; crop.y = (1 - hh) / 2;
      }
      function applyCrop() {
        if (!crop) return; const sx = Math.round(crop.x * cur.width), sy = Math.round(crop.y * cur.height), sw = Math.round(crop.w * cur.width), sh = Math.round(crop.h * cur.height);
        push(); const o = mk(sw, sh); o.getContext('2d').drawImage(cur, sx, sy, sw, sh, 0, 0, sw, sh); cur = o; crop = null; paint();
      }

      /* ----- text & drawing (pointer on the view) ----- */
      let stroke = null;
      view.onpointerdown = e => {
        const r = view.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
        if (tab === 'text') { placeText(px, py); return; }
        if (tab !== 'draw') return;
        push(); stroke = { x: px * cur.width, y: py * cur.height }; view.setPointerCapture(e.pointerId);
        const x = cur.getContext('2d'); x.lineCap = x.lineJoin = 'round'; x.strokeStyle = drawCol; x.lineWidth = cur.width * drawSize / 1000; x.beginPath(); x.moveTo(stroke.x, stroke.y); x.lineTo(stroke.x + .1, stroke.y); x.stroke(); paint(); e.preventDefault();
      };
      view.onpointermove = e => {
        if (!stroke) return; const r = view.getBoundingClientRect(), nx = (e.clientX - r.left) / r.width * cur.width, ny = (e.clientY - r.top) / r.height * cur.height;
        const x = cur.getContext('2d'); x.beginPath(); x.moveTo(stroke.x, stroke.y); x.lineTo(nx, ny); x.stroke(); stroke = { x: nx, y: ny }; paint();
      };
      view.onpointerup = view.onpointercancel = () => { stroke = null; };
      function placeText(px, py) {
        const t = textOpts.t.trim(); if (!t) return; push(); const x = cur.getContext('2d'), fs = Math.round(cur.width * textOpts.size / 100);
        x.font = `700 ${fs}px system-ui, "Noto Sans Devanagari", sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
        const cx = px * cur.width, cy = py * cur.height;
        if (textOpts.bg) { const m = x.measureText(t).width; x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(cx - m / 2 - fs * .3, cy - fs * .65, m + fs * .6, fs * 1.3); }
        x.lineWidth = fs / 9; x.strokeStyle = textOpts.col.toLowerCase() === '#000000' ? '#fff' : 'rgba(0,0,0,.6)'; x.lineJoin = 'round'; x.strokeText(t, cx, cy); x.fillStyle = textOpts.col; x.fillText(t, cx, cy); paint();
      }

      /* ----- panels ----- */
      const slider = (lab, min, max, val, on, unit = '') => { const l = h('label'), out = h('span', '', val + unit), i = document.createElement('input'); i.type = 'range'; i.min = min; i.max = max; i.value = val; i.oninput = () => { out.textContent = i.value + unit; on(+i.value); }; l.append(h('span', '', lab), i, out); return l; };
      const chip = (t, on, active) => { const b = h('button', 'pe-chip' + (active ? ' on' : ''), t); b.type = 'button'; b.onclick = on; return b; };
      const btn = (t, on, pri) => { const b = h('button', 'pe-bt' + (pri ? ' pe-pri' : ''), t); b.type = 'button'; b.onclick = on; return b; };
      const color = (v, on) => { const i = document.createElement('input'); i.type = 'color'; i.value = v; i.oninput = () => on(i.value); return i; };
      function panelFor() {
        panel.textContent = ''; const row = h('div', 'pe-row'); panel.append(row);
        if (tab === 'crop') {
          RATIOS.forEach(([n, r]) => row.append(chip(n, () => { ratio = r; crop = null; paint(); panelFor(); }, ratio === r)));
          panel.append(h('div', 'pe-hint', 'Drag the box to move it and the orange dots to resize.'), withIcon(btn('', applyCrop, true), 'check', 'Apply crop'));
        } else if (tab === 'rotate') {
          row.append(withIcon(btn('', () => rot(-90)), 'left', 'Left'), withIcon(btn('', () => rot(90)), 'rotate', 'Right'), withIcon(btn('', () => flip(true)), 'flipH', 'Flip'), withIcon(btn('', () => flip(false)), 'flipV', 'Flip'));
          panel.append(slider('Straighten', -15, 15, 0, v => { tilt = v; paintTilt(); }, '°'), btn('Apply straighten', applyTilt));
        } else if (tab === 'adjust') {
          row.append(slider('Brightness', 40, 180, adj.b, v => { adj.b = v; paintSoon(); }, '%'), slider('Contrast', 40, 180, adj.c, v => { adj.c = v; paintSoon(); }, '%'), slider('Colour', 0, 200, adj.s, v => { adj.s = v; paintSoon(); }, '%'));
          { const r3 = h('div', 'pe-row'); r3.append(withIcon(btn('', () => { adj.b = 106; adj.c = 112; adj.s = 115; paint(); panelFor(); }), 'wand', 'Auto enhance'), withIcon(btn('', () => { bake(x => { x.drawImage(cur, 0, 0); }); sharpen(.6); paint(); }), 'sharp', 'Sharpen'), withIcon(btn('', () => { adj.b = adj.c = adj.s = 100; paint(); panelFor(); }), 'left', 'Reset')); const r4 = h('div', 'pe-row'); [['Auto levels', autoLevels], ['Vignette', vignette], ['Smooth skin', smoothSkin], ['Lift shadows', liftShadows]].forEach(([n, f]) => { const b = btn(n, () => { f(); paint(); }); r4.append(b); }); panel.append(r3, r4, withIcon(btn('', () => { bakeFilter(); paint(); }, true), 'check', 'Apply')); }
        } else if (tab === 'filters') {
          { const strip = h('div', 'pe-strip'), sm = mk(64, 64), sx = sm.getContext('2d'), sc = Math.max(64 / cur.width, 64 / cur.height); FILTERS.forEach(([n, f]) => { const t = h('button', 'pe-th' + (filter === f ? ' on' : '')); t.type = 'button'; const c = mk(64, 64), cx = c.getContext('2d'); cx.filter = f || 'none'; cx.drawImage(cur, (64 - cur.width * sc) / 2, (64 - cur.height * sc) / 2, cur.width * sc, cur.height * sc); t.append(c, h('span', '', n)); t.onclick = () => { filter = f; paintSoon(); strip.querySelectorAll('.pe-th').forEach(x => x.classList.toggle('on', x === t)); }; strip.append(t); }); panel.append(strip); }
          panel.append(withIcon(btn('', () => { bakeFilter(); paint(); }, true), 'check', 'Apply filter'));
        } else if (tab === 'text') {
          const ti = document.createElement('input'); ti.type = 'text'; ti.value = textOpts.t; ti.placeholder = 'Type your text'; ti.oninput = () => textOpts.t = ti.value;
          row.append(ti, color(textOpts.col, v => textOpts.col = v));
          panel.append(slider('Size', 3, 20, textOpts.size, v => textOpts.size = v, '%'), (() => { const r = h('div', 'pe-row'); r.append(chip('Dark box behind text', function () { textOpts.bg = !textOpts.bg; panelFor(); }, textOpts.bg)); return r; })(), h('div', 'pe-hint', 'Tap on the photo where the text should go. Tap Undo to remove it.'));
        } else if (tab === 'draw') {
          row.classList.add('pe-sw'); row.append(color(drawCol, v => drawCol = v), ...['#ff3b30', '#ffffff', '#000000', '#ffd60a', '#34c759', '#0a84ff'].map(c => { const b = h('button', 'pe-chip'); b.type = 'button'; b.style.cssText = 'width:44px;padding:0;background:' + c; b.onclick = () => { drawCol = c; panelFor(); }; return b; }));
          panel.append(slider('Pen size', 1, 30, drawSize, v => drawSize = v), h('div', 'pe-hint', 'Draw on the photo with your finger. Undo removes the last stroke.'));
        } else if (tab === 'bg') {
          const SW = [['White', '#ffffff'], ['Passport blue', '#2a7de1'], ['Light blue', '#bcd9f7'], ['Red', '#d93025'], ['Grey', '#d9d9d9'], ['Green', '#34a853'], ['Black', '#000000']];
          const sw = h('div', 'pe-row pe-sw'); SW.forEach(([n, c]) => { const b = h('button', 'pe-chip' + (bgCol === c ? ' on' : '')); b.type = 'button'; b.title = n; b.setAttribute('aria-label', n); b.style.cssText = 'width:44px;padding:0;background:' + c; b.onclick = () => { bgCol = c; setBackdrop(c); }; sw.append(b); });
          const custom = color(bgCol, v => { bgCol = v; }); custom.title = 'Pick any colour'; custom.onchange = () => setBackdrop(bgCol); sw.append(custom);
          panel.append(h('div', 'pe-hint', 'Tap a colour to put it behind the person. The first time, the app cuts the person out (works offline after the one-time model download).'), sw,
            withIcon(btn('', () => setBackdrop(bgCol, true), false), 'check', 'Fill see-through areas only'), withIcon(btn('', () => setBackdrop(null), false), 'sharp', 'Blur background'));
        } else if (tab === 'border') {
          let bw = 4, bc = '#ffffff';
          row.append(color(bc, v => bc = v)); panel.append(slider('Thickness', 1, 20, bw, v => bw = v, '%'), btn('Add border', () => bake((x, o) => { const t = Math.round(Math.min(cur.width, cur.height) * bw / 100); x.drawImage(cur, 0, 0); x.lineWidth = t * 2; x.strokeStyle = bc; x.strokeRect(0, 0, cur.width, cur.height); paintAfter(); }), true), btn('Add frame around photo', () => { const t = Math.round(Math.min(cur.width, cur.height) * bw / 100); push(); const o = mk(cur.width + 2 * t, cur.height + 2 * t), x = o.getContext('2d'); x.fillStyle = bc; x.fillRect(0, 0, o.width, o.height); x.drawImage(cur, t, t); cur = o; paint(); }));
        } else if (tab === 'resize') {
          const wi = document.createElement('input'); wi.type = 'number'; wi.value = cur.width; wi.min = 16; const hi = document.createElement('input'); hi.type = 'number'; hi.value = cur.height; hi.min = 16;
          wi.oninput = () => { hi.value = Math.round(wi.value * cur.height / cur.width); }; hi.oninput = () => { wi.value = Math.round(hi.value * cur.width / cur.height); };
          row.append(h('span', '', 'Width'), wi, h('span', '', 'Height'), hi);
          const r2 = h('div', 'pe-row'); [['Small 800 px', 800], ['Medium 1600 px', 1600], ['Large 2400 px', 2400]].forEach(([n, v]) => r2.append(chip(n, () => { const s = v / Math.max(cur.width, cur.height); wi.value = Math.round(cur.width * s); hi.value = Math.round(cur.height * s); })));
          panel.append(r2, btn('Resize', () => { push(); const o = mk(+wi.value, +hi.value), x = o.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, o.width, o.height); cur = o; paint(); panelFor(); }, true));
        }
      }
      const paintAfter = () => setTimeout(paint, 0);
      function rot(d) { bake((x, o) => { o.width = cur.height; o.height = cur.width; const y = o.getContext('2d'); y.translate(o.width / 2, o.height / 2); y.rotate(d * Math.PI / 180); y.drawImage(cur, -cur.width / 2, -cur.height / 2); }); crop = null; paint(); }
      function flip(hz) { bake(x => { x.translate(hz ? cur.width : 0, hz ? 0 : cur.height); x.scale(hz ? -1 : 1, hz ? 1 : -1); x.drawImage(cur, 0, 0); }); paint(); }
      let bgCol = '#ffffff', subj = null, subjOf = null, bgOut = null, base0 = null;
      async function setBackdrop(col, onlyAlpha) {
        const base = cur, fill = sub => { const o = mk(sub.width, sub.height), x = o.getContext('2d'); if (col) { x.fillStyle = col; x.fillRect(0, 0, o.width, o.height); } else { x.filter = 'blur(' + Math.max(4, Math.max(o.width, o.height) / 90) + 'px)'; x.drawImage(base0 || base, 0, 0); x.filter = 'none'; } x.drawImage(sub, 0, 0); return o; };
        try {
          if (onlyAlpha) { push(); cur = fill(cur); bgOut = null; paint(); panelFor(); return; }
          if (!(cur === bgOut && subj)) {
            if (!window.BGAI) throw new Error('The background tool is not available in this build.');
            if (window.PKBusy) await PKBusy.start('Finding the person', 'First time needs a one-time model download; later it works offline');
            try {
              const m = await BGAI.mask(cur), s2 = mk(cur.width, cur.height), x = s2.getContext('2d'); x.drawImage(cur, 0, 0); x.globalCompositeOperation = 'destination-in'; x.drawImage(m, 0, 0); subj = s2;
            } finally { if (window.PKBusy) PKBusy.end(); }
            base0 = cur; push();
          }
          cur = bgOut = fill(subj); paint(); panelFor();
        } catch (e) { window.PKNotify ? PKNotify.fail('Could not change the backdrop', e.message || String(e)) : alert(e.message); }
      }
      let tilt = 0;
      function paintTilt() { paint(); vx.save(); vx.fillStyle = '#14110d'; vx.fillRect(0, 0, view.width, view.height); vx.translate(view.width / 2, view.height / 2); vx.rotate(tilt * Math.PI / 180); const s = 1 + Math.abs(tilt) * .03; vx.scale(s, s); vx.drawImage(cur, -view.width / 2, -view.height / 2, view.width, view.height); vx.restore(); }
      function applyTilt() { if (!tilt) return; const t = tilt; bake((x, o) => { x.translate(o.width / 2, o.height / 2); x.rotate(t * Math.PI / 180); const s = 1 + Math.abs(t) * .03; x.scale(s, s); x.drawImage(cur, -o.width / 2, -o.height / 2); }); tilt = 0; paint(); panelFor(); }
      function autoLevels() {
        bake(x => { x.drawImage(cur, 0, 0); });
        const w = cur.width, hh = cur.height, x = cur.getContext('2d'), im = x.getImageData(0, 0, w, hh), d = im.data, hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
        for (let i = 0; i < d.length; i += 16) { hist[0][d[i]]++; hist[1][d[i + 1]]++; hist[2][d[i + 2]]++; }
        const tot = d.length / 16, lut = hist.map(hs => { let a = 0, lo = 0, hi = 255; for (let v = 0; v < 256; v++) { a += hs[v]; if (a > tot * .005) { lo = v; break; } } a = 0; for (let v = 255; v >= 0; v--) { a += hs[v]; if (a > tot * .005) { hi = v; break; } } const L = new Uint8ClampedArray(256), sp = Math.max(40, hi - lo); for (let v = 0; v < 256; v++) L[v] = (v - lo) * 255 / sp; return L; });
        for (let i = 0; i < d.length; i += 4) { d[i] = lut[0][d[i]]; d[i + 1] = lut[1][d[i + 1]]; d[i + 2] = lut[2][d[i + 2]]; }
        x.putImageData(im, 0, 0);
      }
      function vignette() {
        bake(x => { x.drawImage(cur, 0, 0); const w = cur.width, hh = cur.height, g = x.createRadialGradient(w / 2, hh / 2, Math.min(w, hh) * .35, w / 2, hh / 2, Math.hypot(w, hh) / 2); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.55)'); x.fillStyle = g; x.fillRect(0, 0, w, hh); });
      }
      function smoothSkin() {
        bake(x => { x.drawImage(cur, 0, 0); x.globalAlpha = .55; x.filter = 'blur(' + Math.max(1.5, Math.max(cur.width, cur.height) / 600) + 'px) saturate(1.05)'; x.drawImage(cur, 0, 0); x.filter = 'none'; x.globalAlpha = 1; });
      }
      function liftShadows() {
        bake(x => { x.drawImage(cur, 0, 0); x.globalAlpha = .3; x.globalCompositeOperation = 'screen'; x.filter = 'brightness(1.1) contrast(.85)'; x.drawImage(cur, 0, 0); x.filter = 'none'; x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; });
      }
      function sharpen(a) {
        const w = cur.width, hh = cur.height, x = cur.getContext('2d'), src = x.getImageData(0, 0, w, hh), s = src.data, d = new Uint8ClampedArray(s), r = w * 4;
        for (let y = 1; y < hh - 1; y++) { let p = y * r + 4; for (let i = 1; i < w - 1; i++, p += 4) { for (let k = 0; k < 3; k++) { const q = p + k; d[q] = s[q] + a * (4 * s[q] - s[q - 4] - s[q + 4] - s[q - r] - s[q + r]); } } }
        src.data.set(d); x.putImageData(src, 0, 0);
      }

      [['crop', 'Crop'], ['rotate', 'Rotate'], ['adjust', 'Light'], ['filters', 'Filters'], ['text', 'Text'], ['draw', 'Draw'], ['bg', 'BG'], ['border', 'Border'], ['resize', 'Resize']].forEach(([k, n]) => {
        const b = h('button', k === tab ? 'on' : ''); b.type = 'button'; withIcon(b, k, n, true); b.onclick = () => { if (tab === 'adjust' || tab === 'filters') { /* keep live values for the next tab */ } tilt = 0; tab = k; crop = null; tabsEl.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); paint(); panelFor(); };
        tabsEl.append(b);
      });
      sync(); paint(); panelFor(); addEventListener('resize', () => { crop = null; paint(); });
    });
  }
  window.PKEdit = { open };
  addEventListener('DOMContentLoaded', () => {
    if (typeof TOOLS === 'undefined' || TOOLS.find(t => t.id === 'editor')) return;
    TOOLS.push({
      id: 'editor', section: 'img', group: 'Effects', name: 'Photo editor (crop, text, draw, filters)', multi: false, noRunWait: true,
      desc: 'Open each photo in the full editor: crop, rotate, straighten, brightness and colour, filters, text, drawing, border and resize.', fields: [],
      async run(files, o, prog) {
        const out = [];
        for (let i = 0; i < files.length; i++) { prog(i / files.length); const f = await open(files[i]); if (f) out.push({ blob: f, name: f.name }); }
        if (!out.length) throw new Error('No changes were saved');
        return out;
      }
    });
  });
})();
