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
        const r = await fetch(f.url);
        if (!r.ok) throw new Error('read failed (' + r.status + ')');
        const b = await r.blob();
        files.push(new File([b], f.name || 'file', { type: f.type || b.type || '' }));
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
