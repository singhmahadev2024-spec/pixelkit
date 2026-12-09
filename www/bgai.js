'use strict';
/* On-device background AI: finds the main subject of ANY picture (person, car, product, logo, animal) with a small
   salient-object network (U2-Net, Apache-2.0) run by ONNX Runtime (MIT) in WebAssembly. Nothing is uploaded.
   Two models: "built in" (4.6 MB, ships with the app) and "high quality" (44 MB, Online mode downloads it once and keeps it). */
(function () {
  const BASE = document.baseURI, REPO = (window.PK_CONFIG || {}).repo || 'singhmahadev2024-spec/pixelkit';
  const MODELS = {
    fast: { label: 'built-in model', url: 'vendor/models/u2netp.onnx' },
    hq: { label: 'high-quality model', cache: 'hq-v1', bytes: 44173029, urls: [`https://cdn.jsdelivr.net/gh/${REPO}@main/models/silueta.onnx`, `https://raw.githubusercontent.com/${REPO}/main/models/silueta.onnx`] }
  };
  const SIZE = 320, MEAN = [.485, .456, .406], STD = [.229, .224, .225], CACHE = 'sutrapix-models';
  const say = m => { try { typeof toast === 'function' && toast(m); } catch { } };
  let ortP = null; const sessions = {}; let last = 'built-in model';

  const script = src => new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => bad(new Error('Could not load ' + src)); document.head.append(s); });
  function ort() {
    if (!ortP) ortP = (window.ort ? Promise.resolve() : script(new URL('vendor/ort/ort.wasm.min.js', BASE).href)).then(() => { ort_cfg(); return window.ort; });
    ortP.catch(() => { ortP = null; }); return ortP;
  }
  function ort_cfg() { const e = window.ort.env.wasm; e.wasmPaths = new URL('vendor/ort/', BASE).href; e.numThreads = 1; e.proxy = false; }

  async function cacheGet(key) { try { const c = await caches.open(CACHE), r = await c.match(key); return r ? await r.arrayBuffer() : null; } catch { return null; } }
  async function cachePut(key, buf) { try { const c = await caches.open(CACHE); await c.put(key, new Response(buf)); } catch { } }
  async function download(m) {
    let err; if (window.PKBusy) PKBusy.start('Downloading a component', 'This tool needs the internet once. Connecting…'); try { return await download2(m); } finally { if (window.PKBusy) PKBusy.end(); }
  }
  async function download2(m) {
    let err;
    for (const u of m.urls) {
      try {
        const r = await fetch(u); if (!r.ok) throw new Error('HTTP ' + r.status);
        const total = +r.headers.get('content-length') || m.bytes, rd = r.body.getReader(), parts = []; let got = 0, shown = 0;
        for (; ;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; const pc = Math.floor(100 * got / total / 10) * 10; if (pc > shown) { shown = pc; say(`Downloading the high-quality model… ${Math.min(100, pc)}%`); } if (window.PKBusy) PKBusy.set(100 * got / total, 'Downloading the high-quality background model (needs internet, one time only): ' + Math.round(got / 1048576) + ' of ' + Math.round(total / 1048576) + ' MB'); }
        const buf = new Uint8Array(got); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
        if (got < m.bytes * .9) throw new Error('incomplete download');
        return buf.buffer;
      } catch (e) { err = e; }
    }
    throw err || new Error('download failed');
  }
  async function session(id) {
    if (sessions[id]) return sessions[id];
    const m = MODELS[id], o = await ort();
    let buf;
    if (id === 'fast') { const r = await fetch(new URL(m.url, BASE).href); if (!r.ok) throw new Error('model missing'); buf = await r.arrayBuffer(); }
    else { buf = await cacheGet(m.cache); if (!buf) { buf = await download(m); await cachePut(m.cache, buf); say('High-quality model saved on this device.'); } }
    return (sessions[id] = o.InferenceSession.create(buf, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }).catch(e => { delete sessions[id]; throw e; }));
  }
  const mode = () => (window.PKMode ? PKMode.get() : 'auto');
  /** which model to use right now */
  async function pick() {
    if (mode() !== 'online' && !(await cacheGet(MODELS.hq.cache))) return 'fast';
    if (mode() === 'offline' && !(await cacheGet(MODELS.hq.cache))) return 'fast';
    if (mode() === 'online' && navigator.onLine === false && !(await cacheGet(MODELS.hq.cache))) return 'fast';
    return 'hq';
  }

  /** alpha mask (canvas, alpha = subject) the size of c */
  async function mask(c) {
    let id = await pick(), s;
    try { s = await session(id); }
    catch (e) { if (id === 'hq') { say('High-quality model not available, using the built-in one.'); id = 'fast'; s = await session('fast'); } else throw e; }
    last = MODELS[id].label;
    const o = window.ort, t = mk(SIZE, SIZE), x = t.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, SIZE, SIZE);
    const px = x.getImageData(0, 0, SIZE, SIZE).data, n = SIZE * SIZE, f = new Float32Array(3 * n); let mx = 1;
    for (let i = 0; i < n * 4; i += 4) mx = Math.max(mx, px[i], px[i + 1], px[i + 2]);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) f[k * n + i] = (px[i * 4 + k] / mx - MEAN[k]) / STD[k];
    const out = await s.run({ [s.inputNames[0]]: new o.Tensor('float32', f, [1, 3, SIZE, SIZE]) }), d = out[s.outputNames[0]].data;
    let lo = 1e9, hi = -1e9; for (let i = 0; i < n; i++) { if (d[i] < lo) lo = d[i]; if (d[i] > hi) hi = d[i]; }
    const m = mk(SIZE, SIZE), mx2 = m.getContext('2d'), id2 = mx2.createImageData(SIZE, SIZE), sp = Math.max(1e-6, hi - lo);
    for (let i = 0; i < n; i++) { let v = (d[i] - lo) / sp; v = Math.min(1, Math.max(0, (v - .3) / .4)); v = v * v * (3 - 2 * v); id2.data[i * 4] = id2.data[i * 4 + 1] = id2.data[i * 4 + 2] = 255; id2.data[i * 4 + 3] = Math.round(v * 255); }
    mx2.putImageData(id2, 0, 0);
    const big = mk(c.width, c.height), bx = big.getContext('2d'); bx.imageSmoothingQuality = 'high'; bx.drawImage(m, 0, 0, c.width, c.height);
    return big;
  }
  const hqSaved = async () => !!(await cacheGet(MODELS.hq.cache));
  async function fetchHq() { if (await hqSaved()) return true; await cachePut(MODELS.hq.cache, await download(MODELS.hq)); return true; }
  async function removeHq() { try { await caches.delete(CACHE); } catch { } delete sessions.hq; }
  window.BGAI = { mask, hqSaved, fetchHq, removeHq, last: () => last, models: MODELS };
})();
