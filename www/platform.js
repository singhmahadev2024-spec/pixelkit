/* Platform layer (ports & adapters). The tools never talk to Electron, Capacitor or the browser directly:
   they call Platform.save / chooseFolder / onBack / onOpenFiles and the right adapter does the work.
     desktop  -> window.pkDesktop  (contextBridge API from desktop/preload)
     android  -> Capacitor plugins (Filesystem, Share, App, StatusBar, SplashScreen, Haptics)
     web      -> File System Access API where the browser has it, otherwise a normal download          */
(function () {
  'use strict';
  const LS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { } return null; };
  const D = window.pkDesktop, C = window.Capacitor, native = !!(C && C.isNativePlatform && C.isNativePlatform());
  const NAT = window.PKNative || null, kind = D ? 'desktop' : (native || NAT) ? 'android' : 'web';
  if (NAT) document.documentElement.dataset.native = '1';
  const plug = n => (C && C.Plugins && C.Plugins[n]) || null;
  const isTablet = () => Math.min(screen.width, screen.height) >= 600 && matchMedia('(pointer:coarse)').matches;
  const DEFAULT = { saveMode: kind === 'android' ? 'folder' : kind === 'desktop' ? 'ask' : 'ask' };   // ask | folder | downloads
  let st = { ...DEFAULT, ...(() => { try { return JSON.parse(LS('pk-settings') || '{}'); } catch { return {}; } })() };
  const persist = () => { LS('pk-settings', JSON.stringify(st)); if (D && D.setSettings) D.setSettings({ saveMode: st.saveMode, saveDir: st.saveDir }).catch(() => { }); };
  const hasFSA = () => 'showSaveFilePicker' in window && 'showDirectoryPicker' in window && window.isSecureContext;

  /* tiny IndexedDB key-value for the web folder handle */
  const idb = (mode, fn) => new Promise((res, rej) => { const o = indexedDB.open('pk', 1); o.onupgradeneeded = () => o.result.createObjectStore('kv'); o.onerror = () => rej(o.error); o.onsuccess = () => { const tx = o.result.transaction('kv', mode), r = fn(tx.objectStore('kv')); tx.oncomplete = () => res(r && r.result); tx.onerror = () => rej(tx.error); }; });
  const unique = n => n.replace(/(\.[^.]+)?$/, '_' + Date.now().toString(36).slice(-4) + '$1');

  const u8 = async b => new Uint8Array(await b.arrayBuffer());
  const b64 = async blob => { const buf = await u8(blob); let s = ''; for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode.apply(null, buf.subarray(i, i + 8192)); return btoa(s); };

  /* ---------- adapters: each returns { ok, where, path?, canceled? } ---------- */
  const Desktop = {
    label: () => st.saveMode === 'folder' && st.saveDir ? st.saveDir : st.saveMode === 'downloads' ? 'Downloads/Sutrapix' : 'Ask every time',
    async save(blob, name) { const r = await D.save(name, await u8(blob), { mode: st.saveMode, dir: st.saveDir }); if (r.canceled) return { ok: false, canceled: true }; return { ok: true, path: r.path, where: r.path }; },
    async chooseFolder() { const p = await D.chooseFolder(); if (p) { st.saveDir = p; st.saveMode = 'folder'; persist(); } return p; },
    reveal: p => D.reveal(p), canReveal: true
  };
  const Android = {
    label: () => st.saveMode === 'folder' ? 'Documents/Sutrapix' : 'Choose each time (share sheet)',
    async save(blob, name) {
      if (NAT) {   // native Sutrapix app: write through the Kotlin bridge (MediaStore Downloads, or the share sheet)
        try {
          const share = st.saveMode !== 'folder', mime = blob.type || 'application/octet-stream', bytes = await u8(blob);
          NAT.begin(name, mime, share);
          for (let i = 0; i < bytes.length; i += 393216) { let t = ''; const part = bytes.subarray(i, i + 393216); for (let j = 0; j < part.length; j += 8192) t += String.fromCharCode.apply(null, part.subarray(j, j + 8192)); NAT.chunk(btoa(t)); }
          const r = JSON.parse(NAT.finish());
          if (!r.ok) return r.canceled ? { ok: false, canceled: true } : { ok: false, error: r.error || 'Could not save' };
          return { ok: true, where: r.where, path: r.uri };
        } catch (e) { try { NAT.abort(); } catch { } return { ok: false, error: String((e && e.message) || e) }; }
      }
      const F = plug('Filesystem'), Sh = plug('Share'); if (!F) return Web.save(blob, name);
      if (st.saveMode === 'folder') {
        try { try { await F.requestPermissions(); } catch { } let nm = name; try { await F.stat({ path: 'Sutrapix/' + nm, directory: 'DOCUMENTS' }); nm = unique(name); } catch { } const w = await F.writeFile({ path: 'Sutrapix/' + nm, data: await b64(blob), directory: 'DOCUMENTS', recursive: true }); return { ok: true, path: 'Documents/Sutrapix/' + nm, where: 'Documents/Sutrapix/' + name, uri: w.uri }; }
        catch (e) { st.folderBlocked = true; /* Android refused direct Documents access: use the share sheet so the file is never lost */ }
      }
      if (!Sh) return { ok: false };
      try { const w = await F.writeFile({ path: name, data: await b64(blob), directory: 'CACHE', recursive: true }); await Sh.share({ title: name, files: [w.uri], dialogTitle: 'Save ' + name }); return { ok: true, where: st.folderBlocked && st.saveMode === 'folder' ? 'the app you chose (Android blocked direct folder access)' : 'the app you chose' }; }
      catch (e) { return /cancel/i.test(e.message || '') ? { ok: false, canceled: true } : { ok: false, error: e.message }; }
    },
    chooseFolder: null, canReveal: false
  };
  const Web = {
    label: () => st.saveMode === 'folder' && hasFSA() ? (st.saveDirName ? st.saveDirName + ' (chosen folder)' : 'Chosen folder') : st.saveMode === 'downloads' || !hasFSA() ? 'Browser downloads folder' : 'Ask every time',
    async dirHandle() { try { const h = await idb('readonly', s => s.get('dir')); if (!h) return null; if ((await h.queryPermission({ mode: 'readwrite' })) !== 'granted' && (await h.requestPermission({ mode: 'readwrite' })) !== 'granted') return null; return h; } catch { return null; } },
    async save(blob, name) {
      if (hasFSA() && st.saveMode === 'folder') { const h = await Web.dirHandle(); if (h) { try { let nm = name; for (let i = 0; i < 20; i++) { try { await h.getFileHandle(nm); nm = unique(name); } catch { break; } } const fh = await h.getFileHandle(nm, { create: true }), w = await fh.createWritable(); await w.write(blob); await w.close(); return { ok: true, where: h.name + '/' + nm }; } catch { } } }
      if (hasFSA() && st.saveMode === 'ask') { try { const ext = (name.match(/\.[^.]+$/) || [''])[0], fh = await showSaveFilePicker({ suggestedName: name, types: ext ? [{ description: ext.slice(1).toUpperCase() + ' file', accept: { [blob.type || 'application/octet-stream']: [ext] } }] : undefined }), w = await fh.createWritable(); await w.write(blob); await w.close(); return { ok: true, where: fh.name }; } catch (e) { if (e && e.name === 'AbortError') return { ok: false, canceled: true }; } }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      return { ok: true, where: 'your browser’s downloads folder' };
    },
    async chooseFolder() { if (!hasFSA()) return null; try { const h = await showDirectoryPicker({ mode: 'readwrite' }); await idb('readwrite', s => s.put(h, 'dir')); st.saveMode = 'folder'; st.saveDirName = h.name; persist(); return h.name; } catch { return null; } },
    canReveal: false
  };
  const A = kind === 'desktop' ? Desktop : kind === 'android' ? Android : Web;

  /* ---------- history of recent results (names only, never file contents) ---------- */
  const hist = () => { try { return JSON.parse(LS('pk-hist') || '[]'); } catch { return []; } };
  const addHist = e => { const h = hist().filter(x => !(x.name === e.name && x.t === e.t)); h.unshift(e); LS('pk-hist', JSON.stringify(h.slice(0, 40))); };

  /* ---------- back button & incoming files (stacked handlers) ---------- */
  const backStack = [];
  const Back = { push(fn) { backStack.push(fn); return () => { const i = backStack.indexOf(fn); if (i >= 0) backStack.splice(i, 1); }; }, async handle() { for (let i = backStack.length - 1; i >= 0; i--) { if (await backStack[i]() !== false) return true; } return false; } };
  let fallbackBack = null;
  window.PKBackNative = async () => { let ok = false; try { ok = await Back.handle(); if (!ok && fallbackBack) ok = await fallbackBack(); } catch { } try { NAT.backResult(!!ok); } catch { } };
  if (kind === 'android' && plug('App')) plug('App').addListener('backButton', async () => { if (!(await Back.handle())) { if (fallbackBack && (await fallbackBack())) return; plug('App').exitApp(); } });
  const buzz = () => { const H = plug('Haptics'); if (H && H.impact) H.impact({ style: 'LIGHT' }).catch(() => { }); };

  let queue = Promise.resolve();   // saves run one at a time so names and folder prompts never collide
  const Platform = {
    kind, isTablet, isMobile: () => kind === 'android' && !isTablet(),
    settings: { get: () => ({ ...st }), set: o => { st = { ...st, ...o }; persist(); } },
    caps: { chooseFolder: kind === 'desktop' || (kind === 'web' && hasFSA()), reveal: !!A.canReveal, saveModes: kind === 'android' ? ['folder', 'ask'] : kind === 'desktop' ? ['ask', 'folder', 'downloads'] : hasFSA() ? ['ask', 'folder', 'downloads'] : ['downloads'] },
    saveLabel: () => A.label(),
    async save(blob, name, meta) { const run = () => this._save(blob, name, meta), p = queue.then(run, run); queue = p.catch(() => { }); return p; },
    async _save(blob, name, meta) { const r = await A.save(blob, name); if (r.ok) { addHist({ name, size: blob.size, tool: meta && meta.tool || '', t: Date.now(), path: r.path || '', where: r.where || '' }); buzz(); } return r; },
    async chooseFolder() { return A.chooseFolder ? A.chooseFolder() : null; },
    reveal: p => A.reveal && p ? A.reveal(p) : null,
    history: { list: hist, clear: () => LS('pk-hist', '[]') },
    onBack: fn => Back.push(fn), setBackFallback: fn => { fallbackBack = fn; },
    onOpenFiles(cb) { if (D && D.onOpenFiles) D.onOpenFiles(list => cb(list.map(f => new File([f.bytes], f.name, { type: f.type || '' })))); },
    onMenu(cb) { if (D && D.onMenu) D.onMenu(cb); },
    version: () => (window.PK_CONFIG && PK_CONFIG.version) || '1.0.0',
    haptic: buzz,
    async boot() {
      document.documentElement.dataset.platform = kind; document.documentElement.dataset.form = kind === 'android' ? (isTablet() ? 'tablet' : 'phone') : kind === 'desktop' ? 'desktop' : 'web';
      if (D && D.getSettings) { try { const s = await D.getSettings(); if (s && s.saveMode) { st = { ...st, saveMode: s.saveMode, saveDir: s.saveDir || st.saveDir }; } } catch { } }
      if (kind === 'android' && !NAT) {
        const dark = matchMedia('(prefers-color-scheme: dark)').matches, SB = plug('StatusBar');
        if (SB) { try { await SB.setStyle({ style: dark ? 'DARK' : 'LIGHT' }); await SB.setBackgroundColor({ color: dark ? '#0A160E' : '#FCF7EC' }); } catch { } }
        const SS = plug('SplashScreen'); if (SS) SS.hide().catch(() => { });
      }
    }
  };
  window.Platform = Platform; Platform.ready = Platform.boot();
})();
