// Rewrites the precache list in www/sw.js from the files on disk (run after adding files).
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..', 'www');
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const files = walk(root).map(f => path.relative(root, f).split(path.sep).join('/')).filter(f => f !== 'sw.js' && f !== 'config.js' && !/^vendor\/(ort|models)\//.test(f)).sort();
const ver = 'sutrapix-' + Date.now().toString(36);
let sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
sw = sw.replace(/const CACHE = .*?;/, `const CACHE = '${ver}';`).replace(/const FILES = \[[\s\S]*?\];/, 'const FILES = ' + JSON.stringify(['./'].concat(files)) + ';');
fs.writeFileSync(path.join(root, 'sw.js'), sw);
console.log('precache', files.length, 'files');
// keep the version the apps compare against in step with package.json
const pkgVer = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).version, cfgPath = path.join(root, 'config.js');
if (fs.existsSync(cfgPath)) fs.writeFileSync(cfgPath, fs.readFileSync(cfgPath, 'utf8').replace(/version:\s*"[^"]*"/, `version: "${pkgVer}"`));
