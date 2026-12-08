/* Live camera: take a photo inside the app, then use it in any tool, as a biodata photo, or on a new background.
   PKCamera.open() resolves to a File (JPEG) or null. Works in browsers, the desktop app and the Android app. */
(function () {
  'use strict';
  const h = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };
  const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `camera_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.jpg`; };
  const supported = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

  /* the device's own camera app, used when live preview is not available */
  function fallback() {
    return new Promise(res => {
      const i = h('input'); i.type = 'file'; i.accept = 'image/*'; i.setAttribute('capture', 'user'); i.style.display = 'none'; document.body.append(i);
      i.onchange = () => { res(i.files[0] || null); i.remove(); }; i.oncancel = () => { res(null); i.remove(); }; i.click();
    });
  }
  function explain(e) {
    const n = (e && e.name) || '';
    if (n === 'NotAllowedError' || n === 'SecurityError') return 'Camera permission was refused. Allow the camera for Sutrapix in your device or browser settings, then try again.';
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'No camera was found on this device.';
    if (n === 'NotReadableError') return 'Another app is using the camera. Close it and try again.';
    return 'The camera could not start: ' + ((e && e.message) || n || 'unknown error');
  }

  /* Android app: the phone's own camera app is the most reliable, so use it, then offer to take another */
  async function nativeOpen(opts) {
    const shots = [];
    for (;;) {
      const f = await window.PKNativePhoto();
      if (!f) break;
      const file = new File([f], stamp().replace('.jpg', '_' + (shots.length + 1) + '.jpg'), { type: 'image/jpeg' });
      shots.push(file); if (opts.onShot) opts.onShot(file);
      if (!opts.multi) break;
      const more = await new Promise(r => {
        const d = h('div'); d.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:16px';
        const c = h('div'); c.style.cssText = 'background:#fff;color:#222;border-radius:16px;padding:18px;max-width:320px;width:100%;text-align:center;font:600 16px system-ui';
        c.append(h('div', '', shots.length + ' photo(s) taken'));
        const row = h('div'); row.style.cssText = 'display:flex;gap:10px;margin-top:14px';
        const mk = (t, v, pri) => { const b = h('button', '', t); b.type = 'button'; b.style.cssText = 'flex:1;min-height:48px;border-radius:12px;border:1px solid #bbb;font:600 15px system-ui;background:' + (pri ? '#d9691a;color:#fff;border-color:#d9691a' : '#fff;color:#222'); b.onclick = () => { d.remove(); r(v); }; return b; };
        row.append(mk('Done', false), mk('Take another', true, true)); c.append(row); d.append(c); document.body.append(d);
      });
      if (!more) break;
    }
    if (opts.onClose) opts.onClose();
    return opts.multi ? shots : (shots[0] || null);
  }

  function open(opts) {
    opts = opts || {};
    if (window.PKNativePhoto && window.PKNative && PKNative.takePhoto) return nativeOpen(opts);
    if (!supported()) return fallback();
    return new Promise(resolve => {
      const shots = []; let stream = null, facing = opts.facing || 'user', timer = 0, shot = null, done = false, count = 0, guide = !!opts.guide;
      const inline = !!opts.container; const root = h('div', 'pk-cam' + (inline ? ' inline' : '')); root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Camera');
      const video = h('video', 'pk-cam-v'); video.setAttribute('playsinline', ''); video.muted = true; video.autoplay = true;
      const still = h('img', 'pk-cam-still'); still.hidden = true; still.alt = 'Photo taken';
      const oval = h('div', 'pk-cam-oval'); oval.hidden = !guide;
      const big = h('div', 'pk-cam-count'); big.hidden = true;
      const top = h('div', 'pk-cam-top'), bar = h('div', 'pk-cam-bar');
      const mk = (txt, label, fn, cls) => { const b = h('button', 'pk-cam-b' + (cls ? ' ' + cls : ''), txt); b.type = 'button'; b.setAttribute('aria-label', label); b.onclick = fn; return b; };
      const bClose = mk('×', 'Close camera', () => finish(null)), bFlip = mk('⇄', 'Switch camera', () => { facing = facing === 'user' ? 'environment' : 'user'; start(); });
      const bGuide = mk('Face guide', 'Show face guide', () => { guide = !guide; oval.hidden = !guide || !!shot; bGuide.classList.toggle('on', guide); }, guide ? 'on' : '');
      const bTimer = mk('Timer: off', 'Self-timer', () => { timer = timer === 0 ? 3 : timer === 3 ? 10 : 0; bTimer.textContent = 'Timer: ' + (timer ? timer + 's' : 'off'); });
      const bShot = mk('', 'Take photo', () => snap(), 'pk-cam-shutter');
      const bRetake = mk('Retake', 'Retake', () => { shot = null; still.hidden = true; video.hidden = false; oval.hidden = !guide; swap(); }), bUse = mk('Use photo', 'Use this photo', () => finish(shot), 'pk-cam-use');
      top.append(bClose, h('span', 'pk-cam-title', opts.title || 'Take a photo'), bFlip);
      const bDone = mk('Done (0)', 'Finish', () => finish(null), 'pk-cam-use'); const strip = h('div', 'pk-cam-strip'); const live = h('div', 'pk-cam-row'); live.append(bGuide, bShot, bTimer); if (opts.multi && !inline) { live.append(bDone); bar.prepend(strip); }
      const review = h('div', 'pk-cam-row'); review.append(bRetake, bUse); review.hidden = true;
      const swap = () => { live.hidden = !!shot; review.hidden = !shot; };
      bar.append(live, review);
      const stage = h('div', 'pk-cam-stage'); stage.append(video, still, oval, big);
      root.append(top, stage, bar); (inline ? opts.container : document.body).append(root); if (!inline) { document.body.classList.add('pk-cam-open'); try { if (window.PKNative && PKNative.fullscreen) PKNative.fullscreen(true); } catch (e) { } }

      async function start() {
        stop();
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
          video.srcObject = stream; video.classList.toggle('mirror', facing === 'user'); await video.play().catch(() => { });
        } catch (e) {
          if (done) return;
          if (window.PKNotify) PKNotify.fail('Camera not available', explain(e), { actions: [['Use the camera app instead', async () => { const f = await fallback(); finish(f); }], ['Close', () => finish(null)]] });
          else finish(null);
        }
      }
      function stop() { if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; } }
      async function snap() {
        if (count) return;
        if (timer) { count = timer; big.hidden = false; big.textContent = count; await new Promise(r => { const iv = setInterval(() => { count--; if (count <= 0) { clearInterval(iv); r(); } else big.textContent = count; }, 1000); }); big.hidden = true; count = 0; if (done) return; }
        if (!video.videoWidth) { if (window.PKNotify) PKNotify.info('Camera is still starting', 'Wait a moment and try again.'); return; }
        const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight; c.getContext('2d').drawImage(video, 0, 0);
        const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .95));
        if (!blob) { if (window.PKNotify) PKNotify.fail('Could not take the photo', 'The picture could not be created. Try again.'); return; }
        shot = new File([blob], opts.multi ? stamp().replace('.jpg', '_' + (shots.length + 1) + '.jpg') : (opts.name || stamp()), { type: 'image/jpeg' });
        if (opts.multi) { shots.push(shot); if (opts.onShot) opts.onShot(shot); const t = h('img', 'pk-cam-thumb'); t.src = URL.createObjectURL(blob); t.alt = 'Photo ' + shots.length; strip.append(t); strip.scrollLeft = strip.scrollWidth; bDone.textContent = 'Done (' + shots.length + ')'; stage.classList.add('flash'); setTimeout(() => stage.classList.remove('flash'), 120); shot = null; return; }
        still.src = URL.createObjectURL(blob); still.classList.toggle('mirror', facing === 'user'); still.hidden = false; video.hidden = true; oval.hidden = true; swap();
      }
      function finish(file) {
        if (done) return; done = true; stop(); document.removeEventListener('keydown', key); root.remove(); if (!inline) { document.body.classList.remove('pk-cam-open'); try { if (window.PKNative && PKNative.fullscreen) PKNative.fullscreen(false); } catch (e) { } }
        if (opts.onClose) opts.onClose();
        if (still.src) setTimeout(() => URL.revokeObjectURL(still.src), 2000);
        resolve(opts.multi ? shots.slice() : (file || null));
      }
      const key = e => { if (e.key === 'Escape') finish(null); else if (e.key === ' ' && !shot) { e.preventDefault(); snap(); } };
      if (!inline) document.addEventListener('keydown', key);
      start();
      if (opts.handle) opts.handle.stop = () => finish(null);
    });
  }
  window.PKCamera = { open, supported };
})();
