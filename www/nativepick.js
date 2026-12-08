/* Android app only: opens the system file picker through the native bridge instead of the WebView's own
   chooser (which some devices fail to open or to read from). Files are copied by the app to a private cache
   and handed back here as ordinary File objects. Everything else (web, desktop) is untouched. */
(function () {
  const NAT = window.PKNative;
  if (!NAT || typeof NAT.pickFiles !== 'function') return;
  const waiting = {};
  let seq = 0;
  const say = (m) => { try { window.PKNotify ? PKNotify.fail('Could not open the file', m) : alert(m); } catch (e) {} };

  window.PKPicked = async (id, list, err) => {
    const w = waiting[id]; if (!w) return; delete waiting[id];
    if (err) { say(err); return; }
    if (!list || !list.length) return;
    try {
      const files = [];
      for (const f of list) {
        const parts = []; let off = 0;
        while (off < f.size) {
          const b64 = NAT.pickedChunk(f.file, off, 1048576);
          if (!b64) throw new Error('could not read ' + f.name);
          const bin = atob(b64), u = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
          parts.push(u); off += u.length;
        }
        files.push(new File(parts, f.name || 'file', { type: f.type || '' }));
      }
      const dt = new DataTransfer();
      files.forEach(f => dt.items.add(f));
      w.input.files = dt.files;
      w.input.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (e) { say(String(e && e.message || e)); }
  };

  function open(input) {
    const id = 'p' + Date.now().toString(36) + (++seq);
    waiting[id] = { input };
    try { NAT.pickFiles(input.accept || '', !!input.multiple, id); }
    catch (e) { delete waiting[id]; say('The file picker is not available'); }
  }
  const isFile = el => el && el.tagName === 'INPUT' && el.type === 'file' && !el.hasAttribute('capture') && !el.disabled;

  document.addEventListener('click', e => {
    const el = e.target;
    if (isFile(el)) { e.preventDefault(); e.stopPropagation(); open(el); }
  }, true);

  const orig = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () {
    if (isFile(this)) { open(this); return; }
    return orig.apply(this, arguments);
  };
})();
