// Desktop shell tests that need no Electron binary: pure helpers, CSP, file picking, settings store, preload/main wiring.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { safeName, freeName } = require('../desktop/main/util'), C = require('../desktop/main/config'), { Store } = require('../desktop/main/store'), { pickFiles, readFiles } = require('../desktop/main/files');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pkd-'));
assert.equal(safeName('../../etc/passwd'), 'passwd'); assert.equal(safeName('a<b>:c?.pdf'), 'a_b__c_.pdf'); assert.equal(safeName(''), 'file'); assert.equal(safeName('.hidden'), 'hidden');
fs.writeFileSync(path.join(tmp, 'a.pdf'), 'x'); assert.equal(path.basename(freeName(tmp, 'a.pdf')), 'a (1).pdf'); assert.equal(path.basename(freeName(tmp, 'new.pdf')), 'new.pdf');
const csp = C.csp('https://x.example'); assert.ok(/connect-src 'self' blob: data: https:\/\/x\.example/.test(csp)); assert.ok(!/unsafe-eval(?!')/.test(csp.replace("'wasm-unsafe-eval'", ''))); assert.ok(/object-src 'none'/.test(csp)); assert.ok(!/connect-src[^;]*\*/.test(csp));
assert.ok(!/https?:/.test(C.csp('').split('connect-src')[1]), 'no remote connections when offline');
const s = new Store(path.join(tmp, 's.json'), { saveMode: 'ask' }); s.set({ saveDir: '/x' }); assert.equal(new Store(path.join(tmp, 's.json'), {}).get('saveDir'), '/x'); fs.writeFileSync(path.join(tmp, 'bad.json'), '{oops'); assert.equal(new Store(path.join(tmp, 'bad.json'), { a: 1 }).get('a'), 1);
fs.writeFileSync(path.join(tmp, 'p.PDF'), '%PDF'); fs.writeFileSync(path.join(tmp, 'n.exe'), 'x');
assert.deepEqual(pickFiles([path.join(tmp, 'p.PDF'), path.join(tmp, 'n.exe'), '--flag', path.join(tmp, 'missing.png')]).map(p => path.basename(p)), ['p.PDF']);
readFiles([path.join(tmp, 'p.PDF')]).then(l => { assert.equal(l[0].type, 'application/pdf'); assert.equal(l[0].name, 'p.PDF');
  // every IPC channel used by the preload has a handler in ipc.js and vice versa
  const pre = fs.readFileSync(path.join(__dirname, '../desktop/preload/index.js'), 'utf8'), ipc = fs.readFileSync(path.join(__dirname, '../desktop/main/ipc.js'), 'utf8');
  const used = [...pre.matchAll(/inv\('(pk:\w+)'/g)].map(m => m[1]), handled = [...ipc.matchAll(/h\('(pk:\w+)'/g)].map(m => m[1]);
  used.forEach(ch => assert.ok(handled.includes(ch), 'no handler for ' + ch)); handled.forEach(ch => assert.ok(used.includes(ch) || ch === 'pk:info' || ch === 'pk:checkUpdates', 'unused handler ' + ch));
  const pkg = require('../package.json'); assert.equal(pkg.main, 'desktop/main/index.js'); assert.ok(fs.existsSync(path.join(__dirname, '..', pkg.main)));
  console.log('desktop shell ok'); });
