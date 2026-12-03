// Run after `npx cap add android`: applies the Sutrapix native shell settings to the generated Android project.
// Idempotent. Keeps native code out of git (android/ is generated) while still giving a real, configured Android app.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), A = path.join(root, 'android'), pkg = require('../package.json');
if (!fs.existsSync(A)) { console.error('android/ not found. Run: npx cap add android'); process.exit(1); }
const rd = f => fs.readFileSync(f, 'utf8'), wr = (f, t) => fs.writeFileSync(f, t);
const copyDir = (s, d) => { fs.mkdirSync(d, { recursive: true }); for (const e of fs.readdirSync(s, { withFileTypes: true })) e.isDirectory() ? copyDir(path.join(s, e.name), path.join(d, e.name)) : fs.copyFileSync(path.join(s, e.name), path.join(d, e.name)); };

// 1. icons + brand colours
copyDir(path.join(root, 'android-res'), path.join(A, 'app/src/main/res'));

// 2. manifest: resize with keyboard, no backups, no cleartext, storage permission only where it still applies
const mf = path.join(A, 'app/src/main/AndroidManifest.xml'); let m = rd(mf);
m = m.replace(/android:allowBackup="[^"]*"/, 'android:allowBackup="false"');
if (!/usesCleartextTraffic/.test(m)) m = m.replace('<application', '<application android:usesCleartextTraffic="false"');
if (!/requestLegacyExternalStorage/.test(m)) m = m.replace('<application', '<application android:requestLegacyExternalStorage="true"');
if (!/windowSoftInputMode/.test(m)) m = m.replace('<activity', '<activity android:windowSoftInputMode="adjustResize"');
if (!/WRITE_EXTERNAL_STORAGE/.test(m)) m = m.replace('</manifest>', '    <uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" />\n</manifest>');
wr(mf, m);

// 3. version from package.json
const bg = path.join(A, 'app/build.gradle'); if (fs.existsSync(bg)) { let g = rd(bg); const [a, b, c] = pkg.version.split('.').map(v => parseInt(v, 10) || 0); g = g.replace(/versionCode \d+/, `versionCode ${a * 10000 + b * 100 + (c || 0)}`).replace(/versionName "[^"]*"/, `versionName "${pkg.version}"`); wr(bg, g); }

// 4. app name
const sv = path.join(A, 'app/src/main/res/values/strings.xml'); if (fs.existsSync(sv)) wr(sv, rd(sv).replace(/<string name="app_name">[^<]*</, '<string name="app_name">Sutrapix<'));
console.log('Android project configured for Sutrapix', pkg.version);
