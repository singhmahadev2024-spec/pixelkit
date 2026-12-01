const Lib = require('../www/lib.js');
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');
(async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-'));
  const jpg = new Uint8Array(Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDOooor5s+4P//Z', 'base64'));
  // zip
  const z = await Lib.makeZip([{ name: 'a.txt', blob: new Blob(['hello']) }, { name: 'b/c.txt', blob: new Blob(['world!!']) }]);
  fs.writeFileSync(path.join(out, 't.zip'), Buffer.from(await z.arrayBuffer()));
  // pdf with the icon as a JPEG
  const pdf = Lib.buildPdf([{ jpeg: jpg, w: 8, h: 8, pw: 595.28, ph: 841.89, x: 50, y: 300, dw: 400, dh: 400 }, { jpeg: jpg, w: 8, h: 8, pw: 200, ph: 200, x: 0, y: 0, dw: 200, dh: 200 }]);
  fs.writeFileSync(path.join(out, 't.pdf'), Buffer.from(await pdf.arrayBuffer()));
  // dpi
  const d = Lib.jpegSetDpi(new Uint8Array(jpg), 300);
  assert.strictEqual(Lib.jpegGetDpi(d), 300);
  const noJfif = new Uint8Array([0xFF, 0xD8, 0xFF, 0xDB, 0, 4, 0, 0, 0xFF, 0xD9]);
  assert.strictEqual(Lib.jpegGetDpi(Lib.jpegSetDpi(noJfif, 200)), 200);
  assert.strictEqual(Math.round(Lib.toPx(3.5, 'cm', 300)), 413);
  assert.strictEqual(Math.round(Lib.toPx(35, 'mm', 300)), 413);
  const C = require('../www/crypto.js'), nc = require('crypto');
  for (const n of [0, 3, 55, 56, 64, 1000]) { const b = Buffer.alloc(n, 97); assert.strictEqual(C.hex(C.md5(b)), nc.createHash('md5').update(b).digest('hex')); assert.strictEqual(C.hex(C.sha256(b)), nc.createHash('sha256').update(b).digest('hex')); assert.strictEqual(C.hex(C.hmacSha256(Buffer.from('k'), b)), nc.createHmac('sha256', 'k').update(b).digest('hex')); }
  assert.strictEqual(C.hex(C.rc4(Buffer.from('Key'), Buffer.from('Plaintext'))), 'bbf316e8d940af0ad3');
  console.log('lib + crypto ok', out);
})().catch(e => { console.error(e); process.exit(1); });
