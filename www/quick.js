'use strict';
/* Quick tools: ready-made presets and specialised tools for forms, exams, IDs and photos.
   Everything is local. Background cut-out uses a bundled MediaPipe model (vendor/mp) or a plain-colour fill. */

/* ---------- engines ---------- */
const loadScript = src => new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => bad(new Error('Could not load ' + src)); document.head.append(s); });
let segEngine = null;
async function segMask(c) {
  if (window.BGAI) { try { return await BGAI.mask(c); } catch (e) { console.warn('Background AI failed, using the people model:', e); } }
  if (!segEngine) {
    if (!window.SelfieSegmentation) await loadScript('vendor/mp/selfie_segmentation.js');
    const seg = new SelfieSegmentation({ locateFile: f => new URL('vendor/mp/' + f, document.baseURI).href });
    seg.setOptions({ modelSelection: 0 });
    segEngine = seg;
  }
  const s = Math.min(1, 1024 / Math.max(c.width, c.height)), small = s < 1 ? resample(c, c.width * s, c.height * s) : c;
  const res = await new Promise((ok, bad) => { const t = setTimeout(() => bad(new Error('Background model timed out')), 60000); segEngine.onResults(r => { clearTimeout(t); ok(r); }); segEngine.send({ image: small }).catch(bad); });
  const m = mk(c.width, c.height), x = m.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(res.segmentationMask, 0, 0, m.width, m.height);
  const d = x.getImageData(0, 0, m.width, m.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) { let v = p[i] / 255; v = Math.min(1, Math.max(0, (v - .35) / .3)); v = v * v * (3 - 2 * v); p[i + 3] = v * 255; p[i] = p[i + 1] = p[i + 2] = 255; }
  x.putImageData(d, 0, 0);
  const o = mk(m.width, m.height), ox = o.getContext('2d'); ox.filter = `blur(${Math.max(.6, Math.max(c.width, c.height) / 1400)}px)`; ox.drawImage(m, 0, 0);
  return o; // alpha = person
}
/** Flood-fill mask for plain backgrounds. Alpha 255 = subject. */
function plainMask(c, tol) {
  const w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data, bgm = new Uint8Array(w * h), q = new Int32Array(w * h); let qs = 0, qe = 0;
  const px = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1], [w >> 1, 0], [0, h >> 1], [w - 1, h >> 1], [w >> 1, h - 1]], ref = [0, 0, 0];
  px.forEach(([x, y]) => { const i = (y * w + x) * 4; ref[0] += d[i]; ref[1] += d[i + 1]; ref[2] += d[i + 2]; }); ref.forEach((_, k) => ref[k] /= px.length);
  const t2 = tol * tol, isBg = i => { const dr = d[i * 4] - ref[0], dg = d[i * 4 + 1] - ref[1], db = d[i * 4 + 2] - ref[2]; return dr * dr + dg * dg + db * db <= t2 * 3; };
  const push = i => { if (!bgm[i] && isBg(i)) { bgm[i] = 1; q[qe++] = i; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); } for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (qs < qe) { const i = q[qs++], x = i % w; if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < w * (h - 1)) push(i + w); }
  const m = mk(w, h), x = m.getContext('2d'), id = x.createImageData(w, h);
  for (let i = 0; i < w * h; i++) { id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = 255; id.data[i * 4 + 3] = bgm[i] ? 0 : 255; }
  x.putImageData(id, 0, 0);
  const o = mk(w, h), ox = o.getContext('2d'); ox.filter = `blur(${Math.max(.8, Math.max(w, h) / 900)}px)`; ox.drawImage(m, 0, 0); return o;
}
const subjectMask = (c, method, tol) => method === 'plain' ? plainMask(c, +tol || 40) : segMask(c);
async function replaceBackground(c, bg, method, tol) {
  const mask = await subjectMask(c, method, tol), person = mk(c.width, c.height), px = person.getContext('2d');
  px.drawImage(c, 0, 0); px.globalCompositeOperation = 'destination-in'; px.drawImage(mask, 0, 0);
  const out = mk(c.width, c.height), x = out.getContext('2d'); x.fillStyle = bg || '#ffffff'; x.fillRect(0, 0, out.width, out.height); x.drawImage(person, 0, 0); return out;
}
function stampStrip(out, o) {
  const c = mk(out.width, out.height), x = c.getContext('2d'); x.drawImage(out, 0, 0);
  const sh = Math.max(20, Math.round(out.height * .1)), text = [o.name, o.date].filter(Boolean).join('   ');
  x.fillStyle = '#000'; x.fillRect(0, out.height - sh, out.width, sh); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  let fs = sh * .6; x.font = `700 ${fs}px system-ui,"Noto Sans",sans-serif`; while (x.measureText(text).width > out.width * .94 && fs > 6) { fs -= 1; x.font = `700 ${fs}px system-ui,"Noto Sans",sans-serif`; }
  x.fillText(text, out.width / 2, out.height - sh / 2); return c;
}
function tileSheet(photo, o) {
  const dim = { '4x6': [1200, 1800], a4: [2480, 3508], '5x7': [1500, 2100] }[o.sheet]; if (!dim) return photo;
  const sheet = mk(dim[0], dim[1]), x = sheet.getContext('2d'), gap = 20; x.fillStyle = '#fff'; x.fillRect(0, 0, sheet.width, sheet.height);
  const cols = Math.max(1, Math.floor((sheet.width - gap) / (photo.width + gap))), rows = Math.max(1, Math.floor((sheet.height - gap) / (photo.height + gap)));
  const ox = (sheet.width - (cols * (photo.width + gap) - gap)) / 2, oy = (sheet.height - (rows * (photo.height + gap) - gap)) / 2;
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) { const X = ox + k * (photo.width + gap), Y = oy + r * (photo.height + gap); x.drawImage(photo, X, Y); if (o.border) { x.strokeStyle = '#999'; x.strokeRect(X + .5, Y + .5, photo.width - 1, photo.height - 1); } }
  return sheet;
}
/** Encode inside [kbmin, kb] KB (JPEG is padded up to the minimum). */
async function encodeQ(c, o) {
  let fmt = o.fmt || 'jpg'; if (c.alpha && fmt === 'jpg') fmt = 'png';
  const kb = +o.kb || 0, kmin = +o.kbmin || 0; let blob;
  if (kb > 0) blob = await toTarget(c, kb, fmt === 'png' ? 'image/jpeg' : MIME[fmt], o.pri);
  else blob = await blobOf(fmt === 'jpg' ? flatten(c, o.bg || '#ffffff') : c, MIME[fmt], (+o.q || 92) / 100);
  if (kmin > 0 && blob.type === 'image/jpeg' && blob.size < kmin * 1024) blob = new Blob([blob, new Uint8Array(Math.ceil(kmin * 1024 + 64 - blob.size))], { type: 'image/jpeg' });
  return withDpi(blob, +o.dpi);
}
const grayOf = c => { const o = mk(c.width, c.height), x = o.getContext('2d'); x.filter = 'grayscale(1)'; x.drawImage(c, 0, 0); return o; };

/* ---------- tool factories ---------- */
const QUICK = [];
const UNITS = [['px', 'PX'], ['cm', 'CM'], ['mm', 'MM'], ['in', 'Inches']];
const addQ = t => { QUICK.push({ section: 'more', ...t }); return t; };
const NOTE_EXAM = 'The preset sizes are common starting points. Always check the exact dimensions and KB limits in the official notification and edit the boxes if they differ.';

function sizeTool(c) {
  const f = [];
  if (c.kinds) f.push({ k: 'kind', label: 'Type', type: 'select', def: c.kinds[0][0], options: c.kinds.map(([v, l]) => [v, l]), apply: (v, set) => { const k = c.kinds.find(x => x[0] === v); if (k) { const p = k[2]; set('w', p.w); set('h', p.h); set('u', p.u); set('kbmin', p.min); set('kbmax', p.max); } } });
  const hasSize = c.w !== undefined || c.kinds;
  f.push({ k: 'w', label: 'Width', type: 'number', def: c.w ?? '', min: 0.1, step: 'any', row: 'wh', sep: '×' }, { k: 'h', label: 'Height', type: 'number', def: c.h ?? '', min: 0.1, step: 'any', row: 'wh' }, { k: 'u', label: 'Unit', type: 'select', def: c.u || 'px', row: 'wh', options: UNITS });
  if (hasSize) f.push({ k: 'mode', label: 'Fit', type: 'select', def: c.mode || 'fill', options: [['fill', 'Fill the size (crop extra)'], ['pad', 'Fit inside (add background)'], ['stretch', 'Stretch to exact size']] });
  if (c.stamp) f.push({ k: 'stamp', label: 'Print name & date strip on the photo', type: 'checkbox', def: true }, { k: 'name', label: 'Name', type: 'text', def: '', hide: o => !o.stamp }, { k: 'date', label: 'Date (e.g. 01-01-2000)', type: 'text', def: '', hide: o => !o.stamp });
  if (c.segment) f.push({ k: 'seg', label: 'Replace background (cut out the person)', type: 'checkbox', def: true });
  if (c.segment || c.bgField) f.push({ ...F.bg, adv: false, def: c.bg || '#ffffff', label: 'Background colour' });
  if (c.segment) f.push({ k: 'method', label: 'Cut-out method', type: 'select', adv: true, def: 'ai', options: [['ai', 'Smart (AI model on your device)'], ['plain', 'Plain background (colour fill)']] }, { k: 'tol', label: 'Plain-background tolerance', type: 'range', adv: true, min: 10, max: 120, def: 40, hide: o => o.method !== 'plain' });
  if (hasSize) f.push({ k: 'zoom', label: 'Zoom', type: 'range', adv: true, min: 100, max: 250, def: 100, hide: o => o.mode !== 'fill' }, { k: 'px', label: 'Move left / right', type: 'range', adv: true, min: -50, max: 50, def: 0, hide: o => o.mode !== 'fill' }, { k: 'py', label: 'Move up / down', type: 'range', adv: true, min: -50, max: 50, def: 0, hide: o => o.mode !== 'fill' });
  if (c.gray !== undefined) f.push({ k: 'gray', label: 'Convert to grayscale', type: 'checkbox', def: c.gray });
  if (c.kinds) f.push({ k: 'kbmin', label: 'Minimum size (KB)', type: 'number', def: c.kinds[0][2].min, min: 0, row: 'kbr' }, { k: 'kbmax', label: 'Maximum size (KB)', type: 'number', def: c.kinds[0][2].max, min: 1, row: 'kbr' });
  else { f.push({ ...F.kb, def: c.kb || 0 }); if (c.kbMin !== undefined) f.push({ k: 'kbmin', label: 'Minimum size (KB, pads the file up)', type: 'number', def: c.kbMin, min: 0 }); }
  f.push(F.pri, F.fmt(c.fmt || 'jpg'), F.q, { ...F.dpi, def: c.dpi || '' });
  if (c.sheet) f.push({ k: 'sheet', label: 'Print sheet (several copies on one page)', type: 'select', def: 'none', options: [['none', 'Single photo'], ['4x6', '4 x 6 in sheet'], ['a4', 'A4 sheet'], ['5x7', '5 x 7 in sheet']] }, { k: 'border', label: 'Thin cut-guide border', type: 'checkbox', def: true, hide: o => o.sheet === 'none' });
  return addQ({
    id: c.id, group: c.group, name: c.name, desc: c.desc, cta: c.cta || 'Convert Image', suffix: c.suffix || '_' + c.id.replace(/^q-/, ''), noteText: c.noteText, fields: f, encode: encodeQ,
    async one(img, o) {
      let W = o.w !== '' && o.w != null ? Lib.toPx(+o.w, o.u, 300) : null, H = o.h !== '' && o.h != null ? Lib.toPx(+o.h, o.u, 300) : null;
      if (o.kbmax) o.kb = +o.kbmax;
      if (c.segment && o.seg) img = await replaceBackground(img, o.bg, o.method, o.tol);
      let out;
      if (!W && !H) out = img; else { if (!W) W = H * img.width / img.height; if (!H) H = W * img.height / img.width; out = sizeTo(img, W, H, o.mode || 'fill', o.bg || '#ffffff', (+o.zoom || 100) / 100, +o.px || 0, +o.py || 0); }
      if (o.gray) out = grayOf(out);
      if (c.stamp && o.stamp && (o.name || o.date)) out = stampStrip(out, o);
      if (o.u !== 'px' && !o.dpi && (W || H)) o.dpi = 300;
      if (c.sheet && o.sheet && o.sheet !== 'none') out = tileSheet(out, o);
      return out;
    }
  });
}

/* ---------- 1. Resize presets ---------- */
const G_SIZE = 'Resize to a size', G_KB = 'Compress to a file size', G_ID = 'Passport & ID photos', G_EXAM = 'Exam photos & signatures', G_SIGN = 'Signature makers', G_FX = 'Effects', G_RET = 'Retouch & blur', G_DPI = 'DPI & quality', G_LAYOUT = 'Combine & layout';
const P = (id, name, desc, w, h, u, extra = {}) => sizeTool({ id, name, desc, w, h, u, group: G_SIZE, cta: 'Resize Image', ...extra });

sizeTool({ id: 'q-sig-10-20', group: G_KB, name: 'Signature Between 10kb To 20kb', desc: 'Easily convert image size to 10kb-20kb with our fast, secure tool. Resize dimensions, crop, and download perfect images for government job applications and more.', w: 6, h: 2, u: 'cm', mode: 'pad', kb: 20, kbMin: 10, cta: 'Make Signature', suffix: '_sign_10-20kb' });
P('q-fb-profile', 'Resize Image for Facebook Profile - No Cropping', 'Effortlessly resize your Facebook profile pictures. Adjust your photos to a perfect 1:1 aspect ratio without cropping. Fast, secure, and user-friendly.', 1080, 1080, 'px', { mode: 'pad', bgField: true });
sizeTool({ id: 'q-bd-passport', group: G_ID, name: 'Bangladesh Passport Size Photo', desc: 'Create a perfect Bangladesh passport size photo (45mm x 35mm). Fast, secure, customizable, and compliant with visa photo requirements.', w: 35, h: 45, u: 'mm', mode: 'fill', segment: true, bg: '#ffffff', sheet: true, cta: 'Make Photo', suffix: '_bd_passport', dpi: 300 });
P('q-512', 'Convert Image to 512x512', 'Need a 512x512 image converter for govt jobs or admissions? Supports PNG, JPG, and WEBP formats., secure, and user-friendly for all your needs.', 512, 512, 'px', { cta: 'Convert Image' });
sizeTool({ id: 'q-2x2', group: G_ID, name: '2x2 Image With White Background', desc: 'Make 2x2 images with a white background effortlessly. Resize, download in various formats for a clean, professional touch.', w: 2, h: 2, u: 'in', mode: 'pad', bg: '#ffffff', bgField: true, dpi: 300, sheet: true, cta: 'Make 2x2 Image', suffix: '_2x2' });
sizeTool({ id: 'q-20kb', group: G_KB, name: 'Resize Image to 20kb', desc: 'Resize your images to 20kb. Perfect for forms, job applications, signatures, and official documents.', kb: 20, cta: 'Compress to 20KB', suffix: '_20kb' });
sizeTool({ id: 'q-100kb', group: G_KB, name: 'Resize Image to 100kb', desc: 'Easily resize your images to the required 100KB for job, school, or submissions. Maintain quality while meeting portal specifications.', kb: 100, cta: 'Compress to 100KB', suffix: '_100kb' });
sizeTool({ id: 'q-30-100kb', group: G_KB, name: 'Compress Image Between 30kb To 100kb', desc: 'Resize images between 30kb to 100kb quickly. User-friendly, secure, and perfect for portals.', kb: 100, kbMin: 30, cta: 'Compress Image', suffix: '_30-100kb' });
P('q-6x2', 'Resize Image to 6cm x 2cm', 'Resize your image to 6cm x 2cm. Fast, easy, and secure. Perfect for government job applications. Crop, resize, and download in seconds!', 6, 2, 'cm');
P('q-4x2', 'Resize Image to 4cm x 2cm', 'Resize your image to 4cm x 2cm quickly. Perfect for signature uploads on job portals. Fast, secure, and easy to use.', 4, 2, 'cm');
P('q-300', 'Resize Image to 300x300', 'Resize your images to 300x300 pixels. Perfect for passport photos & documents. Quick, customizable, and precise resizing.', 300, 300, 'px');
P('q-200x230', 'Resize Image to 200x230 Pixels', 'Resize your image to 200 x 230 pixels in seconds! Perfect for government job portals. Secure and easy-to-use tool with manual adjustment and cropping options.', 200, 230, 'px');
P('q-140x60', 'Resize Image to 140x60 Pixels', 'Quickly resize your images to 140 x 60 pixels. Fast, secure, and free tool perfect for resizing signatures for government job portals.', 140, 60, 'px');
P('q-yt', 'Resize Image to 1024x576 for YouTube', 'Resize your images to the perfect 1024 x 576 pixels for YouTube banners in seconds! Free, secure, and easy-to-use.', 1024, 576, 'px');
P('q-240x320', 'Resize Image to 240x320 Pixels', 'Resize images to 240 x 320 pixels quickly and securely. Perfect for government job applications. Easy cropping, compression, and high privacy protection.', 240, 320, 'px');
P('q-320x240', 'Resize Image to 320x240 Pixels', 'Resize images to 320x240 pixels quickly. Free, easy-to-use tool for resizing passport photos, ID photos, and documents in seconds.', 320, 240, 'px');
P('q-4x5', 'Resize Image to 4cm x 5cm', 'Easily resize your image to 4cm x 5cm. Perfect for passport-size photos and official documents. Fast, secure, with background removal and free to use!', 4, 5, 'cm', { segment: true, bg: '#ffffff', segDefaultOff: true });
P('q-1x1', 'Make 1x1 Photo', 'Resize your image to 1x1 inches instantly. Perfect for ID photos, with features like background removal, cropping, and secure image deletion.', 1, 1, 'in', { segment: true, bg: '#ffffff', dpi: 300 });
P('q-480x640', 'Convert image pixels to 480x640', 'Resize images to 480x640 pixels quickly. Perfect for ID photos, offering cropping, background removal, and secure image handling.', 480, 640, 'px', { segment: true, bg: '#ffffff' });
// background removal is opt-in on the generic presets that offer it
['q-4x5', 'q-1x1', 'q-480x640'].forEach(id => { const t = QUICK.find(x => x.id === id), s = t.fields.find(f => f.k === 'seg'); if (s) s.def = false; });

/* ---------- 2. Passport & ID ---------- */
const passportBg = (id, name, desc, bg) => sizeTool({ id, group: G_ID, name, desc, w: 35, h: 45, u: 'mm', mode: 'fill', segment: true, bg, sheet: true, dpi: 300, cta: 'Make Photo', suffix: '_passport' });
passportBg('q-pp-blue', 'Passport Photo with Blue Background', 'Create passport photos with a blue background easily and securely.', '#2f6fbf');
passportBg('q-pp-white', 'Passport Photo with White Background', 'Create passport photos with a pure white background, the universal default for Indian passport, US visa, UK visa, and most government IDs.', '#ffffff');
sizeTool({ id: 'q-whitebg', group: G_ID, name: 'Add White Background to Photo', desc: 'Change any photo background to pure white. The person or product is cut out for you and saved as a full-size JPG.', segment: true, bg: '#ffffff', cta: 'Add White Background', suffix: '_white_bg', noteText: 'Works best on photos of people. For products or logos on a plain background, choose "Plain background" in More options.' });

/* ---------- 3. Exam photos & signatures ---------- */
sizeTool({ id: 'q-tnpsc-photo', group: G_EXAM, name: 'TNPSC Photo Compressor', desc: 'Create TNPSC-compliant photos. Easily adjust size, add name/date, and compress to 40KB JPEG, ready for TNPSC upload.', w: 3.5, h: 4.5, u: 'cm', mode: 'fill', stamp: true, kb: 40, cta: 'Make Photo', suffix: '_tnpsc_photo', noteText: NOTE_EXAM });
sizeTool({ id: 'q-tnpsc-sign', group: G_EXAM, name: 'TNPSC Signature Compressor', desc: "Compress and resize your signature for TNPSC. Meet TNPSC's 3.5x1.5 cm, 10-20 KB requirements quickly. Fast, precise, and private.", w: 3.5, h: 1.5, u: 'cm', mode: 'pad', kb: 20, kbMin: 10, cta: 'Make Signature', suffix: '_tnpsc_sign', noteText: NOTE_EXAM });
sizeTool({ id: 'q-neet', group: G_EXAM, name: 'Resize Image for NEET', desc: 'Resize image for NEET easily. Create passport or postcard photos with name & date in correct size, format & file size in seconds.', mode: 'fill', stamp: true, fmt: 'jpg', cta: 'Make Photo', suffix: '_neet', noteText: NOTE_EXAM,
  kinds: [['photo', 'Passport size photo', { w: 35, h: 45, u: 'mm', min: 10, max: 200 }], ['postcard', 'Postcard size photo', { w: 4, h: 6, u: 'in', min: 10, max: 200 }], ['sign', 'Signature', { w: 6, h: 2, u: 'cm', min: 4, max: 30 }]], w: 35, h: 45, u: 'mm' });
sizeTool({ id: 'q-gate', group: G_EXAM, name: 'Resize Image for GATE', desc: 'Resize image for GATE easily. Create perfect photo & signature as per GATE guidelines. Fast, secure & user-friendly.', mode: 'fill', fmt: 'jpg', cta: 'Make Photo', suffix: '_gate', noteText: NOTE_EXAM,
  kinds: [['photo', 'Photograph', { w: 240, h: 320, u: 'px', min: 20, max: 200 }], ['sign', 'Signature', { w: 160, h: 80, u: 'px', min: 10, max: 100 }]], w: 240, h: 320, u: 'px' });
sizeTool({ id: 'q-ssc', group: G_EXAM, name: 'Resize Image for SSC', desc: 'Make the photo and signature for SSC forms in the usual size and KB range.', mode: 'fill', fmt: 'jpg', cta: 'Make Photo', suffix: '_ssc', noteText: NOTE_EXAM,
  kinds: [['photo', 'Photograph', { w: 3.5, h: 4.5, u: 'cm', min: 20, max: 50 }], ['sign', 'Signature', { w: 4, h: 2, u: 'cm', min: 10, max: 20 }]], w: 3.5, h: 4.5, u: 'cm' });
sizeTool({ id: 'q-ibps', group: G_EXAM, name: 'Resize Image for IBPS / Bank exams', desc: 'Photo, signature, left thumb impression and handwritten declaration for bank exam forms.', mode: 'fill', fmt: 'jpg', cta: 'Make Image', suffix: '_ibps', noteText: NOTE_EXAM,
  kinds: [['photo', 'Photograph', { w: 200, h: 230, u: 'px', min: 20, max: 50 }], ['sign', 'Signature', { w: 140, h: 60, u: 'px', min: 10, max: 20 }], ['thumb', 'Left thumb impression', { w: 240, h: 240, u: 'px', min: 20, max: 50 }], ['decl', 'Handwritten declaration', { w: 800, h: 400, u: 'px', min: 50, max: 100 }]], w: 200, h: 230, u: 'px' });
sizeTool({ id: 'q-rrb', group: G_EXAM, name: 'Resize Image for RRB / Railway', desc: 'Photo and signature for railway recruitment forms.', mode: 'fill', fmt: 'jpg', cta: 'Make Image', suffix: '_rrb', noteText: NOTE_EXAM,
  kinds: [['photo', 'Photograph', { w: 35, h: 45, u: 'mm', min: 30, max: 70 }], ['sign', 'Signature', { w: 35, h: 15, u: 'mm', min: 20, max: 50 }]], w: 35, h: 45, u: 'mm' });
sizeTool({ id: 'q-upsc', group: G_EXAM, name: 'Resize Image for UPSC', desc: 'Photo and signature for UPSC online applications.', mode: 'fill', fmt: 'jpg', cta: 'Make Image', suffix: '_upsc', noteText: NOTE_EXAM,
  kinds: [['photo', 'Photograph', { w: 350, h: 350, u: 'px', min: 20, max: 300 }], ['sign', 'Signature', { w: 350, h: 150, u: 'px', min: 20, max: 300 }]], w: 350, h: 350, u: 'px' });
sizeTool({ id: 'q-jee', group: G_EXAM, name: 'Resize Image for JEE / CUET', desc: 'Photo, signature and postcard photo for national entrance exams.', mode: 'fill', fmt: 'jpg', cta: 'Make Image', suffix: '_jee', noteText: NOTE_EXAM,
  kinds: [['photo', 'Passport photo', { w: 35, h: 45, u: 'mm', min: 10, max: 200 }], ['post', 'Postcard photo', { w: 4, h: 6, u: 'in', min: 10, max: 200 }], ['sign', 'Signature', { w: 35, h: 15, u: 'mm', min: 4, max: 30 }]], w: 35, h: 45, u: 'mm' });

/* ---------- 4. DPI ---------- */
function dpiTool(c) {
  return addQ({
    id: c.id, group: G_DPI, name: c.name, desc: c.desc, cta: c.cta, suffix: c.suffix, noteText: c.noteText, encode: encodeQ,
    fields: [{ k: 'dpi', label: 'Target DPI', type: 'number', def: c.dpi, min: 30, max: 3000 }, { k: 'resample', label: 'Also add pixels so the print size stays the same', type: 'checkbox', def: c.resample },
      { k: 'wpx', label: 'Exact width (px, blank = automatic)', type: 'number', def: c.wpx ?? '', min: 0 }, { k: 'gray', label: 'Convert to grayscale', type: 'checkbox', def: !!c.gray },
      { k: 'from', label: 'Current DPI if unknown', type: 'number', adv: true, def: 72, min: 30 }, { k: 'fmt', label: 'Output:', type: 'radio', def: 'jpg', options: [['jpg', 'JPG'], ['png', 'PNG']] }, F.q],
    async one(img, o, f) {
      let cur = +o.from || 72; if (f && f.type === 'image/jpeg') cur = Lib.jpegGetDpi(new Uint8Array(await f.arrayBuffer())) || cur;
      let W = img.width, H = img.height;
      if (+o.wpx > 0) { H = Math.round(H * +o.wpx / W); W = Math.round(+o.wpx); } else if (o.resample && +o.dpi > cur) { const s = Math.min(+o.dpi / cur, 12000 / Math.max(W, H)); W = Math.round(W * s); H = Math.round(H * s); }
      let out = (W === img.width && H === img.height) ? img : resample(img, W, H);
      if (o.gray) out = grayOf(out); return out;
    }
  });
}
dpiTool({ id: 'q-inc-dpi', name: 'Increase Image DPI', desc: 'Boost image DPI with ease. Increase image DPI for submissions and high-quality prints. Optimize images today!', dpi: 300, resample: true, cta: 'Increase DPI', suffix: '_dpi' });
dpiTool({ id: 'q-dpi600', name: 'Convert Image DPI to 600', desc: 'Convert image DPI to 600 for NADRA. Set 3500px width, apply grayscale, and ensure JPG format. Secure, fast, and NADRA-compliant in seconds.', dpi: 600, resample: false, wpx: 3500, gray: true, cta: 'Convert to 600 DPI', suffix: '_600dpi' });
addQ({
  id: 'q-reduce-res', group: G_DPI, name: 'Reduce Image Resolution', desc: "Reduce the resolution of your images. Instantly change the size of your pictures for job or admission portals. Process up to 10 images at once!", cta: 'Reduce Resolution', suffix: '_small', encode: encodeQ,
  fields: [{ k: 'pct', label: 'Scale (% of original size)', type: 'range', min: 5, max: 100, def: 50 }, { k: 'maxside', label: 'Or longest side (px, blank = use %)', type: 'number', def: '', min: 16 }, F.kb, F.fmt('jpg'), F.q, F.dpi],
  async one(img, o) { const s = +o.maxside > 0 ? Math.min(1, +o.maxside / Math.max(img.width, img.height)) : o.pct / 100; return s >= 1 ? img : resample(img, img.width * s, img.height * s); }
});
addQ({
  id: 'q-inc-mb', group: G_KB, name: 'Increase Image Size in MB', desc: 'Increase image size in MB without quality loss. Secure, fast, and easy to use. Perfect for govt and admission portals.', cta: 'Increase Size', noteText: 'The file is padded with empty data after the image, so the picture itself is not changed.',
  fields: [{ k: 'mb', label: 'Minimum size (MB)', type: 'number', def: 1, min: .05, step: 'any' }],
  async raw(img, o, f) { let b = await blobOf(flatten(img), 'image/jpeg', .98); const need = Math.ceil(o.mb * 1048576) - b.size; if (need > 0) b = new Blob([b, new Uint8Array(need)], { type: 'image/jpeg' }); return { blob: b, name: baseName(f) + '_' + o.mb + 'MB.jpg' }; }
});

/* ---------- 5. Combine, crop, zoom out ---------- */
addQ({
  id: 'q-combine', group: G_LAYOUT, name: 'Combine Multiple Images', desc: 'Combine multiple images for free! Easily merge photos horizontally or vertically, add customizable borders, and fit images perfectly.', cta: 'Combine Images', multi: true, encode: encodeQ,
  fields: [{ k: 'dir', label: 'Direction', type: 'select', def: 'h', options: [['h', 'Side by side (horizontal)'], ['v', 'Top to bottom (vertical)']] }, { k: 'fit', label: 'Fit', type: 'select', def: 'equal', options: [['equal', 'Make all the same height / width'], ['orig', 'Keep original sizes']] },
    { k: 'bw', label: 'Border around each image (px)', type: 'number', def: 6, min: 0, row: 'b' }, { k: 'bc', label: 'Border colour', type: 'color', def: '#000000', row: 'b' }, { k: 'gap', label: 'Gap between images (px)', type: 'number', def: 10, min: 0 }, { ...F.bg, adv: false, label: 'Background colour' }, F.kb, F.fmt('jpg'), F.q],
  async multiRun(imgs, o) {
    const v = o.dir === 'v', bw = +o.bw || 0, gap = +o.gap || 0;
    const side = Math.max(...imgs.map(i => v ? i.c.width : i.c.height));
    let parts = imgs.map(({ c }) => { const s = o.fit === 'equal' ? side / (v ? c.width : c.height) : 1, r = s === 1 ? c : resample(c, c.width * s, c.height * s), f = mk(r.width + bw * 2, r.height + bw * 2), x = f.getContext('2d'); x.fillStyle = o.bc; x.fillRect(0, 0, f.width, f.height); x.drawImage(r, bw, bw); return f; });
    const cross = Math.max(...parts.map(p => v ? p.width : p.height)), total = parts.reduce((a, p) => a + (v ? p.height : p.width), 0) + gap * (parts.length - 1);
    const out = mk(v ? cross : total, v ? total : cross), x = out.getContext('2d'); x.fillStyle = o.bg; x.fillRect(0, 0, out.width, out.height);
    let pos = 0; parts.forEach(p => { x.drawImage(p, v ? (cross - p.width) / 2 : pos, v ? pos : (cross - p.height) / 2); pos += (v ? p.height : p.width) + gap; });
    const b = await encodeQ(out, o); return [{ blob: b, name: 'combined.' + extOf(b), w: out.width, h: out.height }];
  }
});
addQ({
  id: 'q-resize-crop', group: G_LAYOUT, name: 'Resize and Crop Image', desc: 'Easily crop and resize images in seconds. Perfect for job applications, social media, and more. User-friendly, precise, and fast.', cta: 'Crop & Resize', preview: true, suffix: '_cropped', encode: encodeQ,
  noteText: 'Drag on the picture to choose the crop. The same area is used for every image you add.',
  fields: [{ k: 'ratio', type: 'hidden', def: 4 / 3 }, { k: 'lock', label: 'Lock the crop to the width : height ratio', type: 'checkbox', def: true, apply: (v, set) => { set('ratio', v ? (+S.o.w / +S.o.h) || 0 : 0); cropDefault(); } },
    { k: 'w', label: 'Width', type: 'number', def: 800, min: 1, step: 'any', row: 'wh', sep: '×', apply: (v, set) => { if (S.o.lock && +v && +S.o.h) { set('ratio', +v / +S.o.h); cropDefault(); } } },
    { k: 'h', label: 'Height', type: 'number', def: 600, min: 1, step: 'any', row: 'wh', apply: (v, set) => { if (S.o.lock && +v && +S.o.w) { set('ratio', +S.o.w / +v); cropDefault(); } } },
    { k: 'u', label: 'Unit', type: 'select', def: 'px', row: 'wh', options: UNITS }, F.kb, F.fmt('jpg'), F.q, F.dpi],
  async one(c, o) { const r = S.crop, sw = Math.max(1, r.w * c.width), sh = Math.max(1, r.h * c.height), part = mk(sw, sh); part.getContext('2d').drawImage(c, r.x * c.width, r.y * c.height, sw, sh, 0, 0, sw, sh); if (o.u !== 'px' && !o.dpi) o.dpi = 300; return resample(part, Lib.toPx(+o.w, o.u, 300), Lib.toPx(+o.h, o.u, 300)); }
});
addQ({
  id: 'q-zoomout', group: G_LAYOUT, name: 'Zoom Out Image', desc: 'Easily zoom out images for Facebook and WhatsApp profile photos without cropping. Perfect results for seamless image resizing.', cta: 'Zoom Out', suffix: '_zoomout', encode: encodeQ,
  fields: [{ k: 'zoom', label: 'Zoom out (extra space around the photo, %)', type: 'range', min: 0, max: 150, def: 30 }, { k: 'square', label: 'Make it square (1:1)', type: 'checkbox', def: true },
    { k: 'bgm', label: 'Fill the empty space with', type: 'select', def: 'blur', options: [['blur', 'Blurred copy of the photo'], ['color', 'Solid colour']] }, { ...F.bg, adv: false, label: 'Colour', hide: o => o.bgm !== 'color' }, F.fmt('jpg'), F.q, F.dpi],
  async one(c, o) {
    const k = 1 + o.zoom / 100, W = o.square ? Math.max(c.width, c.height) * k : c.width * k, H = o.square ? W : c.height * k, out = mk(W, H), x = out.getContext('2d');
    if (o.bgm === 'blur') { const s = Math.max(W / c.width, H / c.height); x.filter = `blur(${Math.max(W, H) / 40}px) brightness(.9)`; x.drawImage(c, (W - c.width * s) / 2, (H - c.height * s) / 2, c.width * s, c.height * s); x.filter = 'none'; } else { x.fillStyle = o.bg; x.fillRect(0, 0, W, H); }
    x.drawImage(c, (W - c.width) / 2, (H - c.height) / 2); return out;
  }
});

/* ---------- 6. Effects ---------- */
const fxFmt = [F.fmt('auto'), F.q, F.dpi];
addQ({
  id: 'q-mirror', group: G_FX, name: 'Mirror Effect On Image', desc: 'Easily enhance your images with our browser-based Image Mirror Tool! Apply horizontal and vertical mirror effects instantly. Secure, fast, and perfect for transforming multiple images at once.', cta: 'Apply Mirror', suffix: '_mirror', encode: encodeQ,
  fields: [{ k: 'mode', label: 'Effect', type: 'select', def: 'lr', options: [['lr', 'Mirror left half onto right'], ['rl', 'Mirror right half onto left'], ['tb', 'Mirror top half onto bottom'], ['bt', 'Mirror bottom half onto top'], ['quad', 'Four-way (kaleidoscope)'], ['fh', 'Flip horizontally'], ['fv', 'Flip vertically']] }, ...fxFmt],
  async one(c, o) {
    const w = c.width, h = c.height, out = mk(w, h), x = out.getContext('2d'), m = o.mode;
    const half = (sx, sy, sw, sh, dx, dy, fx, fy) => { x.save(); x.translate(dx + (fx ? sw : 0), dy + (fy ? sh : 0)); x.scale(fx ? -1 : 1, fy ? -1 : 1); x.drawImage(c, sx, sy, sw, sh, 0, 0, sw, sh); x.restore(); };
    if (m === 'fh') half(0, 0, w, h, 0, 0, 1, 0); else if (m === 'fv') half(0, 0, w, h, 0, 0, 0, 1);
    else if (m === 'lr') { half(0, 0, w / 2, h, 0, 0, 0, 0); half(0, 0, w / 2, h, w / 2, 0, 1, 0); } else if (m === 'rl') { half(w / 2, 0, w / 2, h, w / 2, 0, 0, 0); half(w / 2, 0, w / 2, h, 0, 0, 1, 0); }
    else if (m === 'tb') { half(0, 0, w, h / 2, 0, 0, 0, 0); half(0, 0, w, h / 2, 0, h / 2, 0, 1); } else if (m === 'bt') { half(0, h / 2, w, h / 2, 0, h / 2, 0, 0); half(0, h / 2, w, h / 2, 0, 0, 0, 1); }
    else { half(0, 0, w / 2, h / 2, 0, 0, 0, 0); half(0, 0, w / 2, h / 2, w / 2, 0, 1, 0); half(0, 0, w / 2, h / 2, 0, h / 2, 0, 1); half(0, 0, w / 2, h / 2, w / 2, h / 2, 1, 1); }
    return out;
  }
});
addQ({
  id: 'q-invert', group: G_FX, name: 'Invert Image', desc: "Securely invert colors, flip horizontally or vertically, and process multiple images in parallel, all within your browser.", cta: 'Apply', suffix: '_invert', encode: encodeQ,
  fields: [{ k: 'inv', label: 'Invert colours', type: 'checkbox', def: true }, { k: 'fh', label: 'Flip horizontally', type: 'checkbox', def: false }, { k: 'fv', label: 'Flip vertically', type: 'checkbox', def: false }, ...fxFmt],
  async one(c, o) { const out = mk(c.width, c.height), x = out.getContext('2d'); if (o.inv) x.filter = 'invert(1)'; x.translate(o.fh ? c.width : 0, o.fv ? c.height : 0); x.scale(o.fh ? -1 : 1, o.fv ? -1 : 1); x.drawImage(c, 0, 0); return out; }
});
addQ({
  id: 'q-black2white', group: G_FX, name: 'Convert Black Image to White', desc: 'Convert black images into white renditions. Secure, fast, and browser-based - convert multiple images with ease!', cta: 'Convert to White', suffix: '_white', encode: encodeQ,
  fields: [{ k: 'mode', label: 'Method', type: 'select', def: 'replace', options: [['replace', 'Turn black / dark areas white (keep other colours)'], ['invert', 'Invert (black becomes white, white becomes black)']] }, { k: 'tol', label: 'How dark counts as black', type: 'range', min: 5, max: 160, def: 60, hide: o => o.mode !== 'replace' }, { k: 'soft', label: 'Edge softness', type: 'range', min: 0, max: 80, def: 30, hide: o => o.mode !== 'replace' }, ...fxFmt],
  async one(c, o) {
    const out = mk(c.width, c.height), x = out.getContext('2d');
    if (o.mode === 'invert') { x.filter = 'invert(1)'; x.drawImage(c, 0, 0); return out; }
    x.fillStyle = '#fff'; x.fillRect(0, 0, out.width, out.height); x.drawImage(c, 0, 0);
    const d = x.getImageData(0, 0, out.width, out.height), p = d.data, t = +o.tol, s = Math.max(1, +o.soft);
    for (let i = 0; i < p.length; i += 4) { const lum = .299 * p[i] + .587 * p[i + 1] + .114 * p[i + 2]; if (lum < t + s) { const k = lum <= t ? 1 : 1 - (lum - t) / s; p[i] += (255 - p[i]) * k; p[i + 1] += (255 - p[i + 1]) * k; p[i + 2] += (255 - p[i + 2]) * k; } }
    x.putImageData(d, 0, 0); return out;
  }
});
addQ({
  id: 'q-watermark', group: G_FX, name: 'Watermark Multiple Images', desc: 'Watermark multiple images free. Bulk watermark photos with text or logos. Fast, secure, no limits, no hidden fees - protect all your images now.', cta: 'Add Watermark', suffix: '_watermark', encode: encodeQ,
  fields: [{ k: 'kind', label: 'Watermark type', type: 'select', def: 'text', options: [['text', 'Text'], ['logo', 'Logo / image']] }, { k: 'text', label: 'Text', type: 'text', def: '© Your Name', hide: o => o.kind !== 'text' }, { k: 'logo', label: 'Logo (PNG with transparent background works best)', type: 'file', def: null, hide: o => o.kind !== 'logo' },
    { k: 'size', label: 'Size (% of image width)', type: 'range', min: 3, max: 80, def: 20 }, { k: 'op', label: 'Opacity', type: 'range', min: 5, max: 100, def: 55 }, { k: 'color', label: 'Text colour', type: 'color', def: '#ffffff', hide: o => o.kind !== 'text' },
    { k: 'tile', label: 'Repeat across the whole image', type: 'checkbox', def: false }, { k: 'rot', label: 'Rotation', type: 'range', min: -90, max: 90, def: 0 }, { k: 'pos', label: 'Position', type: 'select', def: 'br', options: [['tl', 'Top left'], ['tc', 'Top centre'], ['tr', 'Top right'], ['ml', 'Middle left'], ['mc', 'Centre'], ['mr', 'Middle right'], ['bl', 'Bottom left'], ['bc', 'Bottom centre'], ['br', 'Bottom right']], hide: o => o.tile }, ...fxFmt],
  async one(c, o) {
    const out = mk(c.width, c.height), x = out.getContext('2d'); x.drawImage(c, 0, 0);
    let mark; if (o.kind === 'logo') { if (!o.logo) throw new Error('Choose a logo image first'); mark = await loadCanvas(o.logo); const s = c.width * o.size / 100 / mark.width; mark = resample(mark, mark.width * s, mark.height * s); } else {
      if (!o.text.trim()) throw new Error('Enter the watermark text'); const fs = Math.max(8, c.width * o.size / 100 / Math.max(3, o.text.length * .55)), t = mk(10, 10).getContext('2d'); t.font = `700 ${fs}px system-ui,"Noto Sans",sans-serif`;
      mark = mk(Math.ceil(t.measureText(o.text).width) + 8, fs * 1.5); const mx = mark.getContext('2d'); mx.font = t.font; mx.fillStyle = o.color; mx.textBaseline = 'middle'; mx.fillText(o.text, 4, mark.height / 2);
    }
    const put = (cx, cy) => { x.save(); x.globalAlpha = o.op / 100; x.translate(cx, cy); x.rotate(o.rot * Math.PI / 180); x.drawImage(mark, -mark.width / 2, -mark.height / 2); x.restore(); };
    if (o.tile) { const gx = mark.width * 1.6, gy = mark.height * 2.4; for (let r = 0, y = gy / 2; y < c.height + gy; y += gy, r++) for (let X = r % 2 ? gx / 2 : 0; X < c.width + gx; X += gx) put(X, y); } else {
      const m = Math.min(c.width, c.height) * .03 + 4, p = o.pos, cx = p[1] === 'l' ? mark.width / 2 + m : p[1] === 'r' ? c.width - mark.width / 2 - m : c.width / 2, cy = p[0] === 't' ? mark.height / 2 + m : p[0] === 'b' ? c.height - mark.height / 2 - m : c.height / 2; put(cx, cy);
    }
    return out;
  }
});
addQ({
  id: 'q-palette', group: G_FX, name: 'Generate Color Palette From Image', desc: 'Want stunning color palettes from any photo? Our free tool uses images to create color schemes & lets you download them with HEX/RGB codes!', cta: 'Get Palette',
  fields: [{ k: 'n', label: 'Number of colours', type: 'range', min: 2, max: 12, def: 6 }], noteText: 'You get a palette picture to download plus a list of HEX and RGB codes you can copy.',
  async run(files, o, prog) {
    return eachIn(files, prog, async f => {
      const c = await loadCanvas(f), s = Math.min(1, 120 / Math.max(c.width, c.height)), sm = resample(c, c.width * s, c.height * s), d = sm.getContext('2d').getImageData(0, 0, sm.width, sm.height).data, px = [];
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) px.push([d[i], d[i + 1], d[i + 2]]);
      let boxes = [px]; while (boxes.length < +o.n) { boxes.sort((a, b) => b.length - a.length); const b = boxes.shift(); if (b.length < 2) { boxes.push(b); break; } const rg = [0, 1, 2].map(ch => Math.max(...b.map(p => p[ch])) - Math.min(...b.map(p => p[ch]))), ch = rg.indexOf(Math.max(...rg)); b.sort((x, y) => x[ch] - y[ch]); const mid = b.length >> 1; boxes.push(b.slice(0, mid), b.slice(mid)); }
      const cols = boxes.map(b => ({ n: b.length, rgb: [0, 1, 2].map(ch => Math.round(b.reduce((a, p) => a + p[ch], 0) / b.length)) })).sort((a, b) => b.n - a.n), hex = r => '#' + r.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
      const W = 1200, H = 340, out = mk(W, H), x = out.getContext('2d'), w = W / cols.length; x.textAlign = 'center';
      cols.forEach((k, i) => { x.fillStyle = hex(k.rgb); x.fillRect(i * w, 0, w + 1, H); const lum = .299 * k.rgb[0] + .587 * k.rgb[1] + .114 * k.rgb[2]; x.fillStyle = lum > 150 ? '#111' : '#fff'; x.font = `700 ${Math.min(34, w / 6)}px system-ui,sans-serif`; x.fillText(hex(k.rgb), i * w + w / 2, H - 52); x.font = `${Math.min(22, w / 9)}px system-ui,sans-serif`; x.fillText(`rgb(${k.rgb.join(', ')})`, i * w + w / 2, H - 22); });
      const lines = cols.map(k => `${hex(k.rgb)}   rgb(${k.rgb.join(', ')})`).join('\n'), blob = await blobOf(out, 'image/png');
      return [{ blob, name: baseName(f) + '_palette.png', w: W, h: H, before: f.size }, { text: f.name + '\n' + lines }];
    });
  }
});

/* ---------- 7. Blur & retouch ---------- */
const regionShape = { k: 'shape', label: 'Selection shape', type: 'select', def: 'ellipse', options: [['ellipse', 'Oval'], ['rect', 'Rectangle']] };
function regionMask(w, h, shape, feather) {
  const m = mk(w, h), x = m.getContext('2d'), r = S.crop; x.filter = `blur(${feather}px)`; x.fillStyle = '#fff';
  x.beginPath(); if (shape === 'rect') x.rect(r.x * w, r.y * h, r.w * w, r.h * h); else x.ellipse((r.x + r.w / 2) * w, (r.y + r.h / 2) * h, r.w * w / 2, r.h * h / 2, 0, 0, Math.PI * 2); x.fill(); return m;
}
addQ({
  id: 'q-gblur', group: G_RET, name: 'Gaussian Blur Image', desc: 'Apply gaussian blur in seconds. Free tool to blur images or just the background. No limits, no watermarks, secure & easy to use.', cta: 'Blur Image', suffix: '_blur', encode: encodeQ,
  fields: [{ k: 'r', label: 'Blur strength', type: 'range', min: 1, max: 60, def: 12 }, { k: 'bgonly', label: 'Blur only the background (keep the person sharp)', type: 'checkbox', def: false }, { k: 'method', label: 'Cut-out method', type: 'select', adv: true, def: 'ai', options: [['ai', 'Smart (AI model on your device)'], ['plain', 'Plain background (colour fill)']], hide: o => !o.bgonly }, ...fxFmt],
  async one(c, o) {
    const px = o.r * Math.max(c.width, c.height) / 1000, bl = mk(c.width, c.height), bx = bl.getContext('2d'); bx.filter = `blur(${px}px)`; bx.drawImage(c, -px, -px, c.width + px * 2, c.height + px * 2); bx.filter = 'none';
    if (!o.bgonly) return bl;
    const mask = await subjectMask(c, o.method, 40), person = mk(c.width, c.height), p = person.getContext('2d'); p.drawImage(c, 0, 0); p.globalCompositeOperation = 'destination-in'; p.drawImage(mask, 0, 0); bx.drawImage(person, 0, 0); return bl;
  }
});
addQ({
  id: 'q-blurpart', group: G_RET, name: 'Blur Part of an Image', desc: 'Easily blur part of an image. Hide faces, text, or objects with adjustable blur. 100% free, secure, no watermarks, and runs in your browser.', cta: 'Blur Selected Area', preview: true, suffix: '_blurred', encode: encodeQ,
  noteText: 'Drag on the picture to choose the area. The same area is used for every image you add.',
  fields: [{ k: 'fx', label: 'Effect', type: 'select', def: 'blur', options: [['blur', 'Blur'], ['pixel', 'Pixelate'], ['black', 'Black box']] }, { k: 'r', label: 'Strength', type: 'range', min: 2, max: 60, def: 25, hide: o => o.fx === 'black' }, regionShape, ...fxFmt],
  async one(c, o) {
    const w = c.width, h = c.height, fx = mk(w, h), x = fx.getContext('2d'), big = Math.max(w, h);
    if (o.fx === 'blur') { x.filter = `blur(${o.r * big / 500}px)`; x.drawImage(c, 0, 0); x.filter = 'none'; } else if (o.fx === 'pixel') { const s = Math.max(2, Math.round(o.r * big / 500)), t = mk(w / s, h / s); t.getContext('2d').drawImage(c, 0, 0, t.width, t.height); x.imageSmoothingEnabled = false; x.drawImage(t, 0, 0, w, h); } else { x.fillStyle = '#000'; x.fillRect(0, 0, w, h); }
    const part = mk(w, h), p = part.getContext('2d'); p.drawImage(fx, 0, 0); p.globalCompositeOperation = 'destination-in'; p.drawImage(regionMask(w, h, o.shape, o.fx === 'black' ? 0 : 1), 0, 0);
    const out = mk(w, h), ox = out.getContext('2d'); ox.drawImage(c, 0, 0); ox.drawImage(part, 0, 0); return out;
  }
});
function bilateral(d, w, h, r, sc) {
  const out = new Uint8ClampedArray(d.length), lut = new Float32Array(195076); for (let i = 0; i < lut.length; i++) lut[i] = Math.exp(-i / (2 * sc * sc));
  const sp = []; for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) sp.push([x, y, Math.exp(-(x * x + y * y) / (2 * (r * r / 2.2)))]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, r0 = d[i], g0 = d[i + 1], b0 = d[i + 2]; let sr = 0, sg = 0, sb = 0, sw = 0;
    for (const [dx, dy, ws] of sp) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const j = (yy * w + xx) * 4, dr = d[j] - r0, dg = d[j + 1] - g0, db = d[j + 2] - b0, wt = ws * lut[dr * dr + dg * dg + db * db]; sr += d[j] * wt; sg += d[j + 1] * wt; sb += d[j + 2] * wt; sw += wt; }
    out[i] = sr / sw; out[i + 1] = sg / sw; out[i + 2] = sb / sw; out[i + 3] = 255;
  }
  return out;
}
const isSkin = (r, g, b) => { const Y = .299 * r + .587 * g + .114 * b, cb = 128 - .168736 * r - .331264 * g + .5 * b, cr = 128 + .5 * r - .418688 * g - .081312 * b; return Y > 45 && cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173; };
async function retouch(c, o, strong) {
  const w = c.width, h = c.height, s = Math.min(1, 900 / Math.max(w, h)), sm = s < 1 ? resample(c, w * s, h * s) : c, sx = sm.getContext('2d'), sd = sx.getImageData(0, 0, sm.width, sm.height);
  let sup = bilateral(sd.data, sm.width, sm.height, strong ? 6 : 4, strong ? 38 : 30); if (o.smooth > 70) sup = bilateral(sup, sm.width, sm.height, 4, 30);
  const smC = mk(sm.width, sm.height); smC.getContext('2d').putImageData(new ImageData(sup, sm.width, sm.height), 0, 0);
  const smooth = mk(w, h); smooth.getContext('2d').drawImage(smC, 0, 0, w, h);
  const blurLo = mk(w, h), bx = blurLo.getContext('2d'); bx.filter = `blur(${Math.max(1, Math.max(w, h) / 700)}px)`; bx.drawImage(c, 0, 0);
  const od = c.getContext('2d').getImageData(0, 0, w, h), sd2 = smooth.getContext('2d').getImageData(0, 0, w, h), bd = bx.getImageData(0, 0, w, h);
  let area = null; if (o.area === 'sel') area = regionMask(w, h, o.shape, Math.max(w, h) / 40).getContext('2d').getImageData(0, 0, w, h).data;
  const skinC = mk(w, h), skx = skinC.getContext('2d'), skd = skx.createImageData(w, h), a0 = o.smooth / 100, keep = o.texture / 100, useSkin = o.area === 'skin' || (o.area === 'sel' && o.skinonly);
  for (let i = 0; i < w * h; i++) { const k = i * 4; skd.data[k] = skd.data[k + 1] = skd.data[k + 2] = 255; skd.data[k + 3] = (!useSkin || isSkin(od.data[k], od.data[k + 1], od.data[k + 2])) ? 255 : 0; }
  skx.putImageData(skd, 0, 0); const fm = mk(w, h), fx = fm.getContext('2d'); fx.filter = `blur(${Math.max(2, Math.max(w, h) / 300)}px)`; fx.drawImage(skinC, 0, 0); const md = fx.getImageData(0, 0, w, h).data;
  for (let i = 0; i < w * h; i++) {
    const k = i * 4; let m = md[k + 3] / 255; if (area) m *= area[k + 3] / 255; const a = a0 * m;
    for (let ch = 0; ch < 3; ch++) { const orig = od.data[k + ch], v = orig + a * (sd2.data[k + ch] - orig) + keep * a * (orig - bd.data[k + ch]); od.data[k + ch] = v < 0 ? 0 : v > 255 ? 255 : v; }
  }
  let out = mk(w, h); out.getContext('2d').putImageData(od, 0, 0);
  if (o.up > 1) out = resample(out, w * o.up, h * o.up);
  if (+o.sharp > 0) { const bl = mk(out.width, out.height), b2 = bl.getContext('2d'); b2.filter = `blur(${Math.max(1, Math.max(out.width, out.height) / 900)}px)`; b2.drawImage(out, 0, 0); const A = out.getContext('2d').getImageData(0, 0, out.width, out.height), B = b2.getImageData(0, 0, out.width, out.height), amt = o.sharp / 60; for (let i = 0; i < A.data.length; i += 4) for (let ch = 0; ch < 3; ch++) { const v = A.data[i + ch] + amt * (A.data[i + ch] - B.data[i + ch]); A.data[i + ch] = v < 0 ? 0 : v > 255 ? 255 : v; } out.getContext('2d').putImageData(A, 0, 0); }
  if (+o.bright !== 100) { const t = mk(out.width, out.height), tx = t.getContext('2d'); tx.filter = `brightness(${o.bright}%)`; tx.drawImage(out, 0, 0); out = t; }
  return out;
}
const retouchTool = (id, name, desc, cta, d) => addQ({
  id, group: G_RET, name, desc, cta, preview: true, suffix: '_retouched', encode: encodeQ,
  noteText: 'This uses classic skin-smoothing filters that run on your device (no AI model). Pick an area on the picture if you choose "Selected area".',
  fields: [{ k: 'area', label: 'Apply to', type: 'select', def: d.area, options: [['skin', 'Skin-coloured parts of the whole photo'], ['sel', 'Selected area only'], ['all', 'Everything in the photo']] }, regionShape, { k: 'skinonly', label: 'Only smooth skin-coloured pixels inside the area', type: 'checkbox', def: true, hide: o => o.area !== 'sel' },
    { k: 'smooth', label: 'Smoothing', type: 'range', min: 0, max: 100, def: d.smooth }, { k: 'texture', label: 'Keep skin texture', type: 'range', min: 0, max: 70, def: d.texture }, { k: 'sharp', label: 'Sharpen / unblur', type: 'range', min: 0, max: 100, def: d.sharp }, { k: 'bright', label: 'Brightness', type: 'range', min: 80, max: 130, def: d.bright },
    { k: 'up', label: 'Enlarge', type: 'select', def: 1, options: [[1, 'Keep size'], [2, '2x bigger']] }, ...fxFmt],
  async one(c, o) { o.up = +o.up; return retouch(c, o, d.strong); }
});
retouchTool('q-skin', 'Skin Retouching', 'Fast, natural skin retouching. Remove blemishes, smooth skin, unblur faces, and improve image quality - completely free and private.', 'Retouch Skin', { area: 'skin', smooth: 55, texture: 30, sharp: 25, bright: 102, strong: false });
retouchTool('q-face', 'Facial Retouching', 'Smooth skin, unblur faces, and enlarge images with facial retouching - secure, private, and completely free.', 'Retouch Face', { area: 'skin', smooth: 45, texture: 35, sharp: 40, bright: 104, strong: false });
retouchTool('q-wrinkle', 'Remove Wrinkles from Photo', 'Remove wrinkles from a photo free. Smooth skin, clean the face, and enhance photo quality instantly. Fast, secure, and no watermark.', 'Smooth Wrinkles', { area: 'sel', smooth: 80, texture: 22, sharp: 15, bright: 102, strong: true });

/* ---------- 8. Signature makers ---------- */
const SIG_LATIN = ['Caveat', 'Dancing Script', 'Pacifico', 'Great Vibes', 'Satisfy', 'Sacramento', 'Allura', 'Yellowtail', 'Homemade Apple', 'Reenie Beanie', 'Shadows Into Light', 'Indie Flower', 'Permanent Marker', 'Kalam'];
const SIG_DEVA = ['Kalam', 'Amita', 'Karma', 'Yatra One'], SIG_TAMIL = ['Kavivanar', 'Arima Madurai', 'Mukta Malar', 'Hind Madurai', 'Baloo Thambi 2'];
const SIG_SIZES = [['free', 'Free size (fit the text)'], ['6|2|cm', '6 x 2 cm'], ['4|2|cm', '4 x 2 cm'], ['3.5|1.5|cm', '3.5 x 1.5 cm'], ['50|20|mm', '50 x 20 mm'], ['140|60|px', '140 x 60 px']];
function trimCanvas(c) { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0; for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } if (x1 < x0) return c; const o = mk(x1 - x0 + 1, y1 - y0 + 1); o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height); return o; }
function fitSign(mark, o) {
  const pad = 14; if (o.size === 'free') { const c = mk(mark.width + pad * 2, mark.height + pad * 2); c.getContext('2d').drawImage(mark, pad, pad); return c; }
  const [a, b, u] = o.size.split('|'), W = Math.round(Lib.toPx(+a, u, 300)), H = Math.round(Lib.toPx(+b, u, 300)), c = mk(W, H), s = Math.min((W - 2 * pad) / mark.width, (H - 2 * pad) / mark.height); c.getContext('2d').drawImage(mark, (W - mark.width * s) / 2, (H - mark.height * s) / 2, mark.width * s, mark.height * s); return c;
}
function signatureTool(id, name, desc, fonts, sample, cta) {
  return addQ({
    id, group: G_SIGN, name, desc, cta, noFiles: true, noteText: 'Pick a signature below and download it. The PNG has a transparent background; tick the box for a white JPG as well.',
    fields: [{ k: 'mode', label: 'Method', type: 'select', def: 'type', options: [['type', 'Type my name'], ['draw', 'Draw it']] }, { k: 'name', label: 'Your name', type: 'text', def: sample, wide: true, hide: o => o.mode !== 'type' },
      { k: 'pad', label: 'Draw your signature', type: 'pad', def: '', hide: o => o.mode !== 'draw', wide: true }, { k: 'font', label: 'Font', type: 'select', def: 'all', options: [['all', 'Show all fonts']].concat(fonts.map(f => [f, f])), hide: o => o.mode !== 'type' },
      { k: 'color', label: 'Ink colour', type: 'color', def: '#1a237e' }, { k: 'size', label: 'Output size', type: 'select', def: 'free', options: SIG_SIZES }, { k: 'jpg', label: 'Also make a white-background JPG', type: 'checkbox', def: false }],
    async run(files, o) {
      const marks = [];
      if (o.mode === 'draw') { if (!o.pad) throw new Error('Draw your signature first'); const im = new Image(); im.src = o.pad; await im.decode(); const c = mk(im.width, im.height), x = c.getContext('2d'); x.drawImage(im, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = o.color; x.fillRect(0, 0, c.width, c.height); marks.push(['drawn', trimCanvas(c)]); } else {
        const text = (o.name || '').trim(); if (!text) throw new Error('Type your name first');
        for (const f of (o.font === 'all' ? fonts : [o.font])) { try { await document.fonts.load(`80px "${f}"`, text); } catch (e) { /* use fallback */ } const m = mk(10, 10).getContext('2d'); m.font = `80px "${f}",cursive`; const c = mk(Math.ceil(m.measureText(text).width) + 120, 260), x = c.getContext('2d'); x.font = m.font; x.fillStyle = o.color; x.textBaseline = 'middle'; x.fillText(text, 60, 130); marks.push([f, trimCanvas(c)]); }
      }
      const res = [];
      for (const [label, mark] of marks) {
        const c = fitSign(mark, o), png = await blobOf(c, 'image/png'), slug = label.replace(/\s+/g, '_');
        res.push({ blob: png, name: `signature_${slug}.png`, w: c.width, h: c.height });
        if (o.jpg) res.push({ blob: await blobOf(flatten(c), 'image/jpeg', .95), name: `signature_${slug}.jpg`, w: c.width, h: c.height });
      }
      return res;
    }
  });
}
signatureTool('q-sigmaker', 'Signature Maker', 'Free handwritten signature generator. Type your name or draw your signature in handwriting fonts. No signup, no upload, no watermark.', SIG_LATIN, 'Your Name', 'Make Signature');
signatureTool('q-sig-hi', 'Hindi Signature Maker', 'Free Hindi signature generator in Devanagari script. Type your name and pick from handwritten fonts.', SIG_DEVA, 'आपका नाम', 'Make Signature');
signatureTool('q-sig-mr', 'Marathi Signature Maker', 'Free Marathi signature generator in Devanagari script. Type your name and pick from handwritten fonts.', SIG_DEVA, 'तुमचे नाव', 'Make Signature');
signatureTool('q-sig-ta', 'Tamil Signature Generator', 'Free Tamil signature maker. Type your name in Tamil script and pick from handwritten fonts.', SIG_TAMIL, 'உங்கள் பெயர்', 'Make Signature');

/* ---------- links to existing tools + register ---------- */
const QUICK_LINKS = [{ title: 'Resize Image', desc: 'Resize multiple images quickly and easily. Adjust dimensions, compress, and crop images for your needs.', target: { section: 'img', id: 'resize' } }];
TOOLS.push(...QUICK);

/* ---------- catalog page ---------- */
function showCatalog() {
  S.tool = null; $('#toolview').hidden = true; $('#catalog').hidden = false; $('#sidebar').classList.remove('open');
  if (S.section === 'bio' && window.renderBiodataHome) { document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('on', b.id === 'nav-all')); window.renderBiodataHome($('#catalog')); updateRunState(); window.scrollTo(0, 0); return; }
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('on', b.id === 'nav-all'));
  renderCatalog(); updateRunState(); window.scrollTo(0, 0);
}
/* ---------- catalogue (shared by every tab) ---------- */
const ICONS = {
  compress: '<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>', merge: '<path d="m8 6 4-4 4 4M12 2v10.3a4 4 0 0 1-1.17 2.87L4 22M20 22l-5-5"/>',
  split: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.12 15.88M14.47 14.48 20 20M8.12 8.12 12 12"/>', image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>', lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>', crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14M18 22V8a2 2 0 0 0-2-2H2"/>',
  rotate: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>', type: '<path d="M4 7V4h16v3M9 20h6M12 4v16"/>', scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10"/>',
  tag: '<path d="M12 2H2v10l9.29 9.29a1 1 0 0 0 1.42 0l8.58-8.58a1 1 0 0 0 0-1.42z"/><path d="M7 7h.01"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  down: '<path d="M12 3v12m0 0 4-4m-4 4-4-4M4 21h16"/>', table: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>', layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>',
  sparkle: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>', grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>', slides: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>'
};
const ICON_RULES = [[/label|shipping/i, 'tag'], [/passport|id photo|face|portrait/i, 'user'], [/compress|reduce|kb|mb|resize pdf|increase|enlarge|size/i, 'compress'], [/merge|join|combine/i, 'merge'], [/split|extract|delete/i, 'split'],
  [/protect|unlock|password|encrypt/i, 'lock'], [/sign|\bedit|highlight|fill|draw|form|redact/i, 'pen'], [/crop/i, 'crop'], [/rotate|flip/i, 'rotate'], [/text|number|bates|watermark|ocr text|font|caption/i, 'type'], [/ocr|scan/i, 'scan'],
  [/excel|xls|csv|table/i, 'table'], [/powerpoint|ppt|slide|present/i, 'slides'], [/word|epub|\bdoc|to pdf|convert|pdf to/i, 'down'], [/jpg|png|image|photo|picture|signature|resize|dpi|blur|retouch|effect|background/i, 'image'], [/sheet|pages per|layout|organize|rearrange|reorder|nup/i, 'grid']];
const iconFor = s => { const [t, d] = s.split('||'); const r = ICON_RULES.find(([re]) => re.test(t)) || ICON_RULES.find(([re]) => re.test(d || '')); return ICONS[r ? r[1] : 'file']; };
function toolCard(title, desc, go) {
  const ic = el('span', { className: 'ico' }); ic.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${iconFor(title + '||' + desc)}</svg>`;
  return el('button', { type: 'button', className: 'tcard', onclick: go }, ic, el('b', { textContent: title }), el('span', { textContent: desc }));
}
function privacyStrip() {
  return el('div', { className: 'privacy' }, [['Nothing is uploaded', 'Files are processed on this device. They never touch a server.'], ['Fast and private', 'Everything, including OCR in English and Hindi, runs right on your device.'], ['Install it anywhere', 'Windows, Mac and Linux desktop app, and an Android app.']].map(([b, s]) => el('div', {}, el('b', { textContent: b }), el('span', { textContent: s }))));
}
/** One catalogue page: title, intro, group filter chips, grouped cards, privacy strip. entries: [{title, desc, group, go}] */
function renderGrouped(box, q, title, intro, entries, order) {
  box.append(el('h2', { textContent: title }), el('p', { className: 'muted catintro', textContent: intro }));
  const groups = [...new Set(entries.map(e => e.group))].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
  const sel = S.catFilter && groups.includes(S.catFilter) ? S.catFilter : '';
  if (groups.length > 1 && !q) box.append(el('div', { className: 'chips' }, [['', 'All'], ...groups.map(g => [g, g])].map(([v, l]) => el('button', { type: 'button', className: 'fchip' + (v === sel ? ' on' : ''), textContent: l, onclick: () => { S.catFilter = v; renderCatalog(); } }))));
  let any = false;
  groups.filter(g => !sel || g === sel).forEach(g => {
    const list = entries.filter(e => e.group === g && (!q || (e.title + ' ' + e.desc).toLowerCase().includes(q))); if (!list.length) return; any = true;
    box.append(el('h3', { className: 'cathead' }, g, el('small', { textContent: list.length + (list.length === 1 ? ' tool' : ' tools') })), el('div', { className: 'cgrid' }, list.map(e => toolCard(e.title, e.desc, e.go))));
  });
  if (!any) box.append(el('p', { className: 'muted', textContent: 'No tools match your search.' }));
  box.append(privacyStrip());
}
const CAT_INFO = {
  img: ['Image tools', 'Compress to an exact size, resize, crop, convert and make passport photos. Pick a tool, add your pictures and download the result.'],
  pdf: ['PDF tools', 'Merge, split, edit, sign, convert, protect and compress PDFs, including Word, Excel, PowerPoint, EPUB and OCR.'],
  studio: ['Image Studio', '150 small, separate image tools: resize, crop, compress, convert, filters, transforms, drawing, collage, info, social sizes, colour fixes and background tools. Each one does one job. Nothing is uploaded.'],
  bgs: ['Background Studio', 'Professional background removal and replacement: people, products, logos and green screens, then colour, gradient, blur, picture or studio backdrops, passport and shop photos, and hand touch-up. All on your device, no uploads.'],
  more: ['Quick tools', 'Ready-made presets for job forms, exams, ID photos and everyday editing. Everything runs on your device, even without internet.']
};
function renderCatalog() {
  const box = $('#catalog'), q = ($('#search').value || '').trim().toLowerCase(); box.textContent = '';
  if (S.section === 'suite') return renderSuiteCatalog(box, q);
  const [t, i] = CAT_INFO[S.section];
  let entries;
  if (S.section === 'more') {
    entries = QUICK.map(t => ({ title: t.name, desc: t.desc, group: t.group, go: () => selectTool(t.id) }))
      .concat(QUICK_LINKS.map(l => ({ title: l.title, desc: l.desc, group: 'Resize to a size', go: () => { setSection(l.target.section); selectTool(l.target.id); } })));
  } else entries = TOOLS.filter(t => t.section === S.section || (t.section === 'both' && S.section !== 'studio' && S.section !== 'bgs')).map(t => ({ title: t.name, desc: t.desc, group: t.group, go: () => selectTool(t.id) }));
  renderGrouped(box, q, t, i, entries, S.section === 'studio' ? STUDIO_ORDER : S.section === 'bgs' ? BGS_ORDER : CAT_ORDER);
}
const CAT_ORDER = ['Resize to a size', 'Compress to a file size', 'Passport & ID photos', 'Exam photos & signatures', 'Signature makers', 'Effects', 'Retouch & blur', 'DPI & quality', 'Combine & layout', 'Size', 'Photo', 'Edit', 'Convert', 'Compress & Resize', 'Merge & Split', 'Organize', 'Edit, Sign & Fill', 'Stamp & Number', 'Convert from PDF', 'Convert to PDF', 'Shipping labels'];
