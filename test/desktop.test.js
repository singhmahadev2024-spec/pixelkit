// Desktop shell tests that need no Electron binary: pure helpers, CSP, file picking, settings store, preload/main wiring.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { safeName, freeName } = require('../desktop/main/util'), C = require('../desktop/main/config'), { Store } = require('../desktop/main/store'), { pickFiles, readFiles } = require('../desktop/main/files');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pkd-'));
assert.equal(safeName('../../etc/passwd'), 'passwd'); assert.equal(safeName('a<b>:c?.pdf'), 'a_b__c_.pdf'); assert.equal(safeName(''), 'file'); assert.equal(safeName('.hidden'), 'hidden');
fs.writeFileSync(path.join(tmp, 'a.pdf'), 'x'); assert.equal(path.basename(freeName(tmp, 'a.pdf')), 'a (1).pdf'); assert.equal(path.basename(freeName(tmp, 'new.pdf')), 'new.pdf');
const csp = C.csp('https://x.example'); assert.ok(/connect-src 'self' blob: data: https:\/\/cdn\.jsdelivr\.net https:\/\/raw\.githubusercontent\.com https:\/\/x\.example/.test(csp)); assert.ok(!/unsafe-eval(?!')/.test(csp.replace("'wasm-unsafe-eval'", ''))); assert.ok(/object-src 'none'/.test(csp)); assert.ok(!/connect-src[^;]*\*/.test(csp));
assert.ok(!/https?:\/\/(?!cdn\.jsdelivr\.net|raw\.githubusercontent\.com)/.test(C.csp('').split('connect-src')[1]), 'only the model download hosts are allowed when no server is set');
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

// release checker
{
  const R = require('../desktop/main/releases');
  const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
  ok(R.compareVersions('v1.2.1', '1.2.0') === 1 && R.compareVersions('1.2.0', 'v1.2.0') === 0 && R.compareVersions('1.10.0', '1.9.9') === 1 && R.compareVersions('1.0.0', '1.0.1') === -1, 'compareVersions');
  const assets = [{ name: 'Sutrapix.1.2.0.exe', browser_download_url: 'u1' }, { name: 'Sutrapix.Setup.1.2.0.exe', browser_download_url: 'u2' }, { name: 'Sutrapix-1.2.0.dmg', browser_download_url: 'u3' }, { name: 'Sutrapix-1.2.0.AppImage', browser_download_url: 'u4' }, { name: 'app-debug.apk', browser_download_url: 'u5' }];
  ok(R.pickAsset(assets, 'win32').url === 'u2' && R.pickAsset(assets, 'darwin').url === 'u3' && R.pickAsset(assets, 'linux').url === 'u4' && R.pickAsset(assets, 'android').url === 'u5' && R.pickAsset([], 'win32') === null, 'pickAsset');
  (async () => {
    const f = body => async () => body;
    const rel = await R.latestRelease('a/b', async () => ({ ok: true, status: 200, json: async () => ({ tag_name: 'v1.3.0', html_url: 'p', body: 'notes', assets }) }), 'linux');
    ok(rel.version === '1.3.0' && rel.asset.url === 'u4', 'latestRelease');
    ok((await R.latestRelease('a/b', async () => ({ ok: false, status: 404 }), 'linux')) === null, '404 means no release');
    let threw = false; try { await R.latestRelease('bad repo', async () => ({}), 'linux'); } catch { threw = true; } ok(threw, 'bad repo rejected');
    console.log('release checker ok');
  })();
}
