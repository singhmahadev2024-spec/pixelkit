/* Home: the first page of the website. Search every tool, jump to a module, see what Sutrapix is. */
(function () {
  if (window.PKNative) return; /* the Android app has its own native Home */
  const $ = s => document.querySelector(s), el = (t, a = {}, ...k) => { const n = document.createElement(t); Object.assign(n, a); k.flat().forEach(c => n.append(c)); return n; };
  const MODS = [
    ['img', 'Image tools', 'Compress to exact KB, resize, crop, convert, passport photos.'],
    ['pdf', 'PDF tools', 'Merge, split, compress, protect and convert PDFs.'],
    ['more', 'Quick tools', 'One-tap helpers for forms, exams and portals.'],
    ['studio', 'Image Studio', 'Edit, retouch, make collages and draw.'],
    ['bgs', 'Background Studio', 'Remove or replace backgrounds on your device.'],
    ['bio', 'Biodata Maker', '4,704 matrimonial biodata templates.'],
    ['suite', 'PDF suite', 'Sign, annotate, organise and convert documents.'],
  ];
  const CHIPS = ['Compress', 'Resize', 'Passport', 'Merge PDF', 'Remove background', 'Word to PDF', 'OCR', 'Protect PDF'];
  const secOf = t => t.section === 'both' ? 'img' : (t.section || 'img');
  let home, results, input;

  function open(sec, toolId) {
    hide(); window.pkGo(sec);
    if (toolId) { try { selectTool(toolId); } catch (e) { } }
    scrollTo(0, 0);
  }
  function hide() { document.body.classList.remove('on-home'); if (home) home.hidden = true; }
  function show() { document.body.classList.add('on-home'); home.hidden = false; document.querySelectorAll('.tab.on').forEach(b => b.classList.remove('on')); scrollTo(0, 0); input && input.focus({ preventScroll: true }); try { window.PK && PK.view && PK.view('home'); } catch (e) { } }

  function find(q) {
    q = q.trim().toLowerCase(); results.textContent = '';
    if (!q) { results.hidden = true; return; }
    const words = q.split(/\s+/), hits = TOOLS.filter(t => { const h = (t.name + ' ' + (t.desc || '') + ' ' + (t.group || '')).toLowerCase(); return words.every(w => h.includes(w)); }).slice(0, 12);
    results.hidden = false;
    if (!hits.length) { results.append(el('p', { className: 'hm-none', textContent: 'No tool matches "' + q + '". Try a shorter word, like "pdf" or "photo".' })); return; }
    hits.forEach(t => results.append(el('button', { type: 'button', className: 'hm-hit', onclick: () => open(secOf(t), t.id) },
      el('b', { textContent: t.name }), el('span', { textContent: (MODS.find(m => m[0] === secOf(t)) || [])[1] || '' }), el('small', { textContent: t.desc || '' }))));
  }

  function build() {
    const count = id => TOOLS.filter(t => secOf(t) === id).length;
    input = el('input', { type: 'search', id: 'hm-q', placeholder: 'What do you need? Try "compress to 50 KB" or "merge pdf"', 'aria-label': 'Search all tools', autocomplete: 'off', oninput: e => find(e.target.value) });
    results = el('div', { className: 'hm-results', hidden: true, role: 'list' });
    const chips = el('div', { className: 'hm-chips' }, ...CHIPS.map(c => el('button', { type: 'button', textContent: c, onclick: () => { input.value = c; find(c); input.focus(); } })));
    const grid = el('div', { className: 'hm-grid' }, ...MODS.map(([id, name, blurb]) => el('button', { type: 'button', className: 'hm-card', onclick: () => open(id) },
      el('b', { textContent: name }), el('span', { textContent: blurb }), el('small', { textContent: id === 'bio' ? '4,704 templates' : count(id) + ' tools' }))));
    const trust = el('ul', { className: 'hm-trust' },
      ...[['Runs on your device', 'Photos and documents are processed in your browser and are never uploaded.'], ['Works offline', 'Install it once and keep using it without internet.'], ['Free, no watermark', 'No sign-up needed to use any tool.']].map(([h, p]) => el('li', {}, el('b', { textContent: h }), el('span', { textContent: p }))));
    const tool = id => TOOLS.find(t => t.id === id);
    const strip = (title, ids, note) => { const list = ids.map(tool).filter(Boolean); if (!list.length) return []; return [el('h3', { textContent: title }), note ? el('p', { className: 'hm-note', textContent: note }) : '', el('div', { className: 'hm-list' }, ...list.map(t => el('button', { type: 'button', className: 'hm-tool', onclick: () => open(secOf(t), t.id) }, el('b', { textContent: t.name }), el('small', { textContent: t.desc || '' }))))]; };
    const popular = strip('Popular tools', ['compress', 'resize', 'passport', 'p-merge', 'p-compress', 'p-sign', 'st-qr', 'p-ocr']);
    const fresh = strip('New tools', ['qrread', 'st-qr', 'circle', 'palette', 'p-reverse', 'p-blank', 'p-meta', 'q-ssc', 'q-ibps', 'q-rrb', 'q-upsc', 'q-jee'], 'Added in the latest update: QR tools, more PDF tools and more exam photo sizes.');
    const faq = el('div', { className: 'hm-faq' }, el('h3', { textContent: 'Questions' }),
      ...[['Are my files uploaded anywhere?', 'No. Every tool runs inside your browser or app. Your photos and PDFs stay on your device.'], ['Does it work without internet?', 'Yes. After the first load the site works offline, and the Android and desktop apps work offline from the start.'], ['Is it free?', 'Yes. There is no watermark and no sign-up needed. An account only lets you back up your biodata.'], ['Are the exam photo sizes exact?', 'They are common starting sizes. Always check the size and KB limit in your exam notice and edit the boxes if they differ.']].map(([q, a]) => el('details', {}, el('summary', { textContent: q }), el('p', { textContent: a }))));
    const app = el('div', { className: 'hm-app' }, el('b', { textContent: 'Get the app' }), el('span', { textContent: 'Install Sutrapix for Android, Windows, macOS or Linux. It works fully offline.' }), el('a', { href: 'https://github.com/singhmahadev2024-spec/pixelkit/releases/latest', target: '_blank', rel: 'noopener', textContent: 'See downloads' }));
    home = el('section', { id: 'home', 'aria-label': 'Home' },
      el('div', { className: 'hm-hero' },
        el('h2', { textContent: 'Image and PDF tools that keep your files on your device.' }),
        el('p', { textContent: 'Compress to an exact size, resize, make passport photos, merge and sign PDFs, remove backgrounds and build a biodata. Free, and it works offline.' }),
        input, chips,
        el('div', { className: 'hm-cam' },
          el('button', { type: 'button', className: 'hm-camb', textContent: 'Take a photo and change its background', onclick: async () => { const f = await PKCamera.open({ guide: true, title: 'Take a photo' }); if (!f) return; hide(); window.pkGo('bgs'); try { selectTool('bs-image'); } catch (e) { } addFiles([f]); scrollTo(0, 0); PKNotify.ok('Photo added', 'Pick a background picture or colour, then press the button.', { ms: 5000 }); } }),
          el('button', { type: 'button', className: 'hm-camb ghost', textContent: 'Camera to biodata photo', onclick: () => open('bio') })),
        results),
      el('h3', { textContent: 'Choose a toolkit' }), grid, ...popular, ...fresh, trust, app, faq,
      el('p', { className: 'hm-credit', textContent: 'Designed and developed by I3 Mitrakosh Infotech Private Limited' }));
    $('.layout').before(home);
  }

  addEventListener('DOMContentLoaded', () => {
    if (typeof TOOLS === 'undefined' || !window.pkGo) return;
    build();
    document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', hide));
    const h1 = $('header h1'); if (h1) { h1.style.cursor = 'pointer'; h1.setAttribute('role', 'link'); h1.tabIndex = 0; h1.onclick = show; h1.onkeydown = e => { if (e.key === 'Enter') show(); }; }
    const go = window.pkGo; window.pkGo = s => { hide(); return go(s); };
    /* direct links such as #bio or ?tool=... skip Home */
    const deep = location.hash.length > 1 || /[?&](tool|sec)=/.test(location.search);
    if (deep) hide(); else { document.body.classList.add('on-home'); home.hidden = false; document.querySelectorAll('.tab.on').forEach(b => b.classList.remove('on')); }
    window.pkHome = show;
  });
})();
