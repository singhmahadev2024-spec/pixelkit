'use strict';
/* PDF suite tab: a card catalogue where every card opens a working tool (new ones below, others are presets of the PDF tools). */
const byId = id => TOOLS.find(t => t.id === id);
function alias(src, id, group, name, desc, defs = {}, extra = {}) {
  const t = byId(src); if (!t) throw new Error('missing tool ' + src);
  const { fields, ...rest } = extra, base = fields || t.fields;
  return { ...t, section: 'suite', id, group, name, desc, base: undefined, cta: CTA[src], fields: base.map(f => f.k in defs ? { ...f, def: defs[f.k] } : f), ...rest };
}
const G = { cmp: 'Compress PDF', mrg: 'Merge & Split PDF', to: 'Convert to PDF', from: 'Convert from PDF', edit: 'Edit, Sign & Fill PDF', org: 'Organize PDF Pages', prot: 'Protect PDF', lab: 'Shipping Label Croppers', more: 'More Compress & Resize Tools' };
const SUITE_ORDER = Object.values(G);
const SUITE = [];
const addS = t => SUITE.push(t);

/* ----- shipping label cropper (also offered in the PDF tab) ----- */
const labelFields = skipDef => [
  { k: 'region', label: 'Find the label', type: 'select', def: 'auto', options: [['auto', 'Detect automatically'], ['manual', 'Use the numbers below']] },
  ...regionFields([0, 0, 100, 50]).map(f => ({ ...f, hide: o => o.region !== 'manual' })),
  { k: 'skip', label: 'Skip pages', type: 'select', def: skipDef, options: [['none', 'Keep all pages'], ['invoice', 'Skip invoice pages (found by their text)'], ['even', 'Skip even pages'], ['odd', 'Skip odd pages']] },
  { k: 'size', label: 'Output page', type: 'select', def: '4x6', options: [['4x6', '4 x 6 in thermal label'], ['a4', 'A4, 4 labels per sheet'], ['crop', 'Exact cropped size']] },
  { k: 'test', label: 'Test: process first page only', type: 'checkbox', def: false }];
async function cropLabels(files, o, prog) {
  return each(files, prog, async f => {
    const js = await openJs(f), src = await loadDoc(f), out = await PL.PDFDocument.create(), sp = src.getPages(), emb = []; let skipped = 0;
    for (let i = 0; i < sp.length; i++) {
      if ((o.skip === 'even' && i % 2 === 1) || (o.skip === 'odd' && i % 2 === 0)) { skipped++; continue; }
      if (o.skip === 'invoice') {
        const tx = (await (await js.getPage(i + 1)).getTextContent()).items.map(t => t.str).join(' ');
        if (/tax invoice|bill of supply|cash\s*memo|invoice no|invoice number/i.test(tx)) { skipped++; continue; }
      }
      const mb = sp[i].getMediaBox(); let r;
      if (o.region === 'manual') r = { l: 0 + o.rx / 100, t: o.ry / 100, w: Math.min(1 - o.rx / 100, o.rw / 100), h: Math.min(1 - o.ry / 100, o.rh / 100) };
      else r = detectLabel((await renderPage(js, i + 1, 1.2)).c); 
      if (!r) { skipped++; continue; }
      const left = mb.x + r.l * mb.width, right = left + r.w * mb.width, top = mb.y + mb.height - r.t * mb.height, bottom = top - r.h * mb.height;
      emb.push(await out.embedPage(sp[i], { left, right, top, bottom })); prog(i / sp.length); if (o.test) break;
    }
    if (!emb.length) throw new Error('No label pages found. Try "Use the numbers below" or keep all pages.');
    if (o.size === 'a4') {
      const [W, H] = PAGE_SIZES.a4, cw = W / 2, ch = H / 2;
      for (let i = 0; i < emb.length; i += 4) { const pg = out.addPage([W, H]); for (let k = 0; k < 4 && i + k < emb.length; k++) { const e = emb[i + k], s = Math.min((cw - 12) / e.width, (ch - 12) / e.height); pg.drawPage(e, { x: (k % 2) * cw + (cw - e.width * s) / 2, y: H - (Math.floor(k / 2) + 1) * ch + (ch - e.height * s) / 2, width: e.width * s, height: e.height * s }); } }
    } else emb.forEach(e => {
      if (o.size === 'crop') return out.addPage([e.width, e.height]).drawPage(e);
      const W = 288, H = 432, s = Math.min(W / e.width, H / e.height);
      out.addPage([W, H]).drawPage(e, { x: (W - e.width * s) / 2, y: H - e.height * s, width: e.width * s, height: e.height * s });
    });
    return { ...outPdf(f, '_labels', pdfBlob(await out.save())), note: `${emb.length} label(s) cropped${skipped ? ', ' + skipped + ' page(s) skipped' : ''}. Check the first page before printing: layouts differ between sellers.` };
  });
}
const labelTool = (id, section, group, name, desc, skip) => ({ section, id, group, name, desc, cta: 'Crop Labels', fields: labelFields(skip), run: cropLabels });
TOOLS.push(labelTool('p-label', 'pdf', 'Shipping labels', 'Shipping label cropper (Meesho / Flipkart / Amazon)', 'Finds the label on each page and fits it to 4x6 in or 4 per A4 sheet. Switch to manual numbers if a layout is not detected.', 'none'));
addS(labelTool('s-meesho', 'suite', G.lab, 'Meesho Label Cropper', 'Crop Meesho shipping labels for thermal or A4 printing.', 'none'));
addS(labelTool('s-flipkart', 'suite', G.lab, 'Flipkart Label Cropper', 'Crop Flipkart shipping labels, with no file size limit.', 'none'));
addS(labelTool('s-amazon', 'suite', G.lab, 'Amazon Label Cropper', 'Crop Amazon Easy Ship and Self Ship labels to 4x6 and skip the invoice pages.', 'invoice'));

/* ----- new tools ----- */
const pdfSplit = byId('p-split');
addS({
  ...alias('p-split', 's-split', G.mrg, 'Split PDF', 'Split a PDF into pages, ranges or sizes, in your browser.'),
  fields: [{ ...pdfSplit.fields[0], options: [...pdfSplit.fields[0].options, ['size', 'Maximum file size']] }, ...pdfSplit.fields.slice(1),
    { k: 'maxkb', label: 'Largest size per file (KB)', type: 'number', def: 500, min: 20, hide: o => o.mode !== 'size' }],
  async run(files, o, prog) {
    if (o.mode !== 'size') return pdfSplit.run(files, o, prog);
    return each(files, prog, async f => {
      const { src, groups } = await splitBySize(f, +o.maxkb), res = [];
      for (let g = 0; g < groups.length; g++) res.push({ ...outPdf(f, '_part' + (g + 1), await extractPages(src, groups[g])), note: `Pages ${groups[g][0] + 1}-${groups[g][groups[g].length - 1] + 1}` });
      if (groups.some(g => g.length === 1)) res.push({ text: 'A single page can be bigger than your limit; such parts are kept as one page each.' });
      return res;
    });
  }
});
const pdfMerge = byId('p-merge');
const mergeKeep = pagesField('', 'Keep only these pages of the merged file, in this order (blank = all). Example: 1-3,5,last');
const mergeRun = async (files, o, prog) => {
  const r = await pdfMerge.run(files, o, prog);
  if (!o.pages || !o.pages.trim()) return r;
  const d = await PL.PDFDocument.load(await bytesOf(r[0].blob)), idx = parseRanges(o.pages, d.getPageCount());
  if (!idx.length) throw new Error('No valid pages in the page list');
  return [{ ...r[0], blob: await extractPages(d, idx) }];
};
addS(alias('p-merge', 's-merge', G.mrg, 'Merge PDFs (Rearrange & Remove Pages)', 'Join PDFs into one file, then reorder or remove pages.', {}, { fields: [...pdfMerge.fields, { ...mergeKeep, wide: true }], run: mergeRun }));
addS(alias('p-merge', 's-mergecomp', G.mrg, 'Merge & Compress PDF', 'Join several PDFs and shrink the result to an exact size in one go.', { kb: 200 }, { fields: [...pdfMerge.fields, { ...mergeKeep, wide: true }], run: mergeRun }));
addS(alias('p-merge', 's-mergeimg', G.mrg, 'Merge PDFs and Images', 'Combine PDFs and JPG photos into one PDF, in any order.', {}, { fields: [...pdfMerge.fields, { ...mergeKeep, wide: true }], run: mergeRun }));

const pdfJpg = byId('p-jpg');
addS({
  ...alias('p-jpg', 's-jpg', G.from, 'Convert PDF To JPG', 'Save PDF pages as high-quality JPG images, or pull out the images inside.'), cta: 'Convert to Images',
  fields: [{ k: 'what', label: 'Get', type: 'select', def: 'pages', options: [['pages', 'Every page as an image'], ['images', 'Only the pictures inside the PDF']] },
    ...pdfJpg.fields.map(f => f.k === 'dpi' ? { ...f, hide: o => o.what === 'images' } : f), { k: 'min', label: 'Ignore pictures smaller than (px)', type: 'number', def: 40, min: 1, hide: o => o.what !== 'images' }],
  async run(files, o, prog) { return o.what === 'images' ? each(files, prog, f => extractImages(f, o, prog)) : pdfJpg.run(files, o, prog); }
});
addS(alias('p-crop', 's-crop', G.org, 'Crop PDF', 'Trim the margins of every page, or set a different crop for each.', {}, {
  fields: [...byId('p-crop').fields.slice(0, 4), { k: 'custom', label: 'Different crop for some pages: one per line as  page: top, bottom, left, right (mm). Example  2: 0,30,0,0', type: 'textarea', def: '', wide: true }, pagesField('', 'Pages for the margins above (blank = all)')],
  async run(files, o, prog) {
    const over = {}; (o.custom || '').split('\n').forEach(l => { const m = l.match(/^\s*(\d+)\s*:\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/); if (m) over[+m[1] - 1] = m.slice(2).map(Number); });
    return each(files, prog, async f => {
      const d = await loadDoc(f), pages = d.getPages(), glob = new Set(parseRanges(o.pages, pages.length));
      pages.forEach((p, i) => {
        const [t, b, l, r] = over[i] || (glob.has(i) ? [+o.t, +o.b, +o.l, +o.r] : [0, 0, 0, 0]); if (!(t || b || l || r)) return;
        const { x, y, width, height } = p.getMediaBox(), nw = width - (l + r) * MM, nh = height - (t + b) * MM;
        if (nw < 20 || nh < 20) throw new Error(`Page ${i + 1}: trim is larger than the page`);
        p.setCropBox(x + l * MM, y + b * MM, nw, nh); p.setMediaBox(x + l * MM, y + b * MM, nw, nh);
      });
      return outPdf(f, '_cropped', pdfBlob(await d.save()));
    });
  }
}));

/* ----- size-bar tools (Pi7 layout: Target size [100] [KB] + button on one row) ----- */
function sizeTool(id, group, name, desc, kb, base = 'p-compress', label = 'Target size') {
  const t = byId(base), mb = kb >= 1024 && kb % 1024 === 0;
  return {
    ...t, section: 'suite', id, group, name, desc, base: undefined, inline: true, cta: CTA[base], dropLabel: "Select Or Drag & Drop PDF's Here", pickLabel: 'Select PDF',
    fields: [{ k: 'unit', type: 'hidden', def: mb ? 'MB' : 'KB' }, { k: 'val', label, type: 'sizeunit', unit: 'unit', def: mb ? kb / 1024 : kb },
      ...(base === 'p-compress' ? [{ ...t.fields.find(f => f.k === 'mode'), adv: true }] : [])],
    async run(files, o, prog) {
      const k = Math.round(+o.val * (o.unit === 'MB' ? 1024 : 1)); if (!(k >= (base === 'p-compress' ? 5 : 1))) throw new Error('Enter a valid size');
      return t.run(files, { ...o, kb: k, mode: o.mode || 'smart' }, prog);
    }
  };
}
addS(sizeTool('s-compress', G.cmp, 'PDF Compressor (Keeps Text)', 'Make a PDF smaller while every word stays selectable. Runs in your browser.', 200));
addS(sizeTool('s-kb', G.cmp, 'Resize PDF In KB', 'Shrink a PDF to the exact KB a form or portal asks for.', 100));
addS(sizeTool('s-enlarge', G.cmp, 'Increase PDF Size', 'Make a PDF bigger, to 100KB, 500KB, 1MB or any size a form needs.', 100, 'p-enlarge', 'Minimum size'));

/* ----- presets of existing tools ----- */
addS(alias('p-word2pdf', 's-word', G.to, 'Word to PDF', 'Turn .docx, .doc, .odt or .rtf files into clean PDFs, up to 6 at once.'));
addS(alias('p-ppt2pdf', 's-ppt', G.to, 'PowerPoint to PDF', 'Convert PowerPoint slides to PDF on your device. Nothing is uploaded.'));
addS(alias('p-xls2pdf', 's-xls', G.to, 'Excel to PDF', 'Convert Excel sheets to PDF with all the columns fitted on the page. Nothing is uploaded.'));
addS(alias('p-text2pdf', 's-txt', G.to, 'Text to PDF', 'Type or paste text and get a PDF with your font, page size and margins.'));
addS(alias('p-epub2pdf', 's-epub', G.to, 'EPUB to PDF Converter', 'Turn an EPUB ebook into a printable PDF with the page size and font you pick.'));
addS(alias('p-pptview', 's-pptview', G.to, 'PPT Viewer', 'Open and present PowerPoint files online without PowerPoint.'));
addS(alias('p-2word', 's-2word', G.from, 'Convert PDF To Word', 'Convert a PDF to an editable Word file, free and with no watermark.'));
addS(alias('p-2excel', 's-2excel', G.from, 'PDF to Excel', 'Turn PDF tables into rows and columns you can sort and add up.'));
addS(alias('p-text', 's-text', G.from, 'PDF to Text', 'Copy or download the text of a PDF. Scanned pages are read too.', {}, { cta: 'Extract Text' }));
addS(alias('p-2epub', 's-2epub', G.from, 'PDF to EPUB Converter', 'Turn one or more PDFs into an ebook for your reader.'));
addS(alias('p-ocr', 's-ocr', G.from, 'OCR PDF', 'Make a scanned PDF searchable and copyable. English and Hindi work offline; 20+ more languages need a one-time download.'));
addS(alias('p-text', 's-count', G.from, 'Count Words in PDF', 'Count the words and characters in a PDF.', {}, { cta: 'Count Words' }));
addS(alias('p-edit', 's-edit', G.edit, 'Edit PDF Online', 'Edit text and images, add or remove pages, sign, and add links.'));
addS(alias('p-sign', 's-sign', G.edit, 'Sign PDF', 'Draw, type or upload your signature and place it on any PDF.'));
addS(alias('p-form', 's-form', G.edit, 'Fill PDF Form', 'Type into the fields, tick boxes and sign, then download the filled form.'));
addS(alias('p-sign', 's-addimg', G.edit, 'Add Image to PDF', 'Place a photo, logo or stamp on any page, resize it and set its opacity.', { mode: 'upload' }));
addS(alias('p-highlight', 's-hl', G.edit, 'PDF Highlighter', 'Highlight text in a PDF in the color you choose.'));
addS(alias('p-redact', 's-redact', G.edit, 'PDF Redactor', 'Black out text or images so they are removed for good, not just covered.'));
addS(alias('p-watermark', 's-wm', G.edit, 'PDF Watermark', 'Stamp text or an image across your pages.'));
addS(alias('p-bw', 's-contrast', G.edit, 'PDF Contrast Editor', 'Brighten faded scans, sharpen dim text, or make a PDF grayscale.', { mode: 'fix' }));
addS(alias('p-bw', 's-bw', G.edit, 'PDF to Black and White', 'Grayscale or pure black and white, all pages or some, text still selectable.', { mode: 'bw' }));
addS(alias('p-verify', 's-verify', G.edit, 'Verify Signed PDF', 'Check who sealed a PixelKit signed PDF, when, and whether it changed since.'));
addS(alias('p-edit', 's-classic', G.edit, 'Edit PDF Online (Classic Version)', 'The simpler editor with the tools in a left-hand column.', {}, { opt: { classic: true } }));
addS(alias('p-reorder', 's-reorder', G.org, 'Rearrange PDF Pages', 'Put the pages of a PDF in a new order, then save.'));
addS(alias('p-delete', 's-delete', G.org, 'Delete PDF Pages', 'Delete the pages you do not need from a PDF.'));
addS(alias('p-rotate', 's-rotate', G.org, 'Rotate PDF', 'Turn one page or the whole PDF the right way up.'));
addS(alias('p-crop', 's-crop1', G.org, 'Crop Single PDF Page', 'Crop one page of a PDF without touching the rest.', { pages: '1' }, { fields: byId('p-crop').fields.map(f => f.k === 'pages' ? { ...f, label: 'Page to crop (number)', def: '1' } : f) }));
addS(alias('p-cropimg', 's-cropimg', G.org, 'Crop Image from PDF', 'Cut a picture out of a PDF page and save it as an image.'));
addS(alias('p-size', 's-a4', G.org, 'Change PDF Page Size to A4', 'Make every page the same size: A4, Letter, Legal, A3 or A5.'));
addS(alias('p-nup', 's-nup', G.org, 'Multiple Pages Per Sheet', 'Put 2, 4, 6 or more pages on one sheet.'));
addS(alias('p-nup', 's-2up', G.org, '2 Pages Per Sheet', 'Print two pages on one sheet, side by side or stacked.', { n: '2' }));
addS(alias('p-number', 's-num', G.org, 'Add Page Number to PDF', 'Add page numbers in the position and style you want.'));
addS(alias('p-number', 's-bates', G.org, 'Add Bates Numbering to PDF', 'Stamp Bates numbers on legal papers with your own prefix and start number.', { mode: 'bates' }));
addS(alias('p-protect', 's-protect', G.prot, 'Password Protect PDF', 'Lock a PDF with a password and limit printing or editing.'));
addS(alias('p-unlock', 's-unlock', G.prot, 'Unlock PDF', 'Take the password off a PDF you own, in your browser.'));
const CMP = [[20, 'Get a signature page or ID scan under 20KB in your browser.'], [25, 'Land between the 20KB and 50KB upload limits, with no watermark.'], [30, 'Get a scanned page under 30KB and keep it readable.'], [40, 'Fit a page or two under 40KB, free in your browser.'], [50, 'Compress any PDF to 50KB or less in a few seconds.'], [100, 'Reduce a PDF to 100KB for job forms and admissions.'], [150, 'Bring a PDF down to 150KB and keep the text readable.'], [200, 'Shrink a PDF to 200KB, the most common upload limit.'], [250, 'Compress a PDF to 250KB with a few clicks.'], [300, 'Get a PDF under 300KB for government and exam portals.'], [400, 'Reduce a PDF to 400KB and keep the quality.'], [500, 'Shrink a PDF to 500KB for email and online forms.'],
  [1024, 'Get a PDF under 1MB for faster uploads and sharing.'], [2048, 'Compress a PDF to 2MB in seconds.'], [3072, 'Bring a PDF down to 3MB without losing quality.'], [4096, 'Reduce a PDF to 4MB and save storage space.'], [5120, 'Get a large PDF under 5MB while it stays sharp.'], [10240, 'Shrink a very large PDF to 10MB or less.']];
CMP.forEach(([kb, d]) => addS(sizeTool('c-' + kb, G.more, 'Compress PDF To ' + (kb >= 1024 ? kb / 1024 + 'MB' : kb + 'kb'), d, kb)));
[['Reduce PDF Size', 'Reduce a PDF to 100KB, 200KB, 1MB or any size you type.', 100], ['Resize PDF in MB', 'Bring a big PDF under 1MB, 2MB, 5MB or 10MB.', 1024], ['Resize PDF', 'Change a PDF to the file size you want.', 300], ['PDF KB to MB', 'Resize a PDF to an exact MB size like 1MB, 2MB or 5MB.', 2048]]
  .forEach(([n, d, kb], i) => addS(sizeTool('m-' + i, G.more, n, d, kb)));
addS(alias('p-extract', 's-extract', G.org, 'Extract Pages from PDF', 'Pull selected pages into a new PDF.'));
TOOLS.push(...SUITE);

/* ----- catalogue cards (same order and wording as the list) ----- */
const SUITE_CARDS = [
  ['Most Used Tools', [['Compress PDF in KB', 's-kb'], ['Merge PDF', 's-merge'], ['PDF to JPG', 's-jpg'], ['PDF to Word', 's-2word'], ['Word to PDF', 's-word'], ['Image to PDF', 's-mergeimg'], ['Increase PDF Size', 's-enlarge'], ['Sign PDF', 's-sign'], ['Edit PDF', 's-edit'], ['Split PDF', 's-split'], ['Compress PDF to 200KB', 'c-200'], ['Compress PDF to 100KB', 'c-100'], ['Fill PDF Form', 's-form'], ['Delete PDF Pages', 's-delete'], ['Crop PDF', 's-crop']]],
  ...SUITE_ORDER.map(g => [g, SUITE.filter(t => t.group === g).map(t => [t.name, t.id, t.desc])]),
  ['Other Links', [['Bates Numbering to PDF', 's-bates'], ['Convert MB PDF to KB', 'm-3'], ['Split and Merge PDF', 's-split'], ['Extract Pages from PDF', 's-extract']]]
];
function renderSuiteCatalog(box, q) {
  const entries = [];
  SUITE_CARDS.forEach(([g, cards]) => cards.forEach(([n, id, d]) => entries.push({ title: n, desc: d || byId(id).desc, group: g, go: () => selectTool(id) })));
  renderGrouped(box, q, 'PDF suite', 'Every tool below works on your device, online or offline. Pick one, add your files and download the result.', entries, SUITE_CARDS.map(c => c[0]));
}
