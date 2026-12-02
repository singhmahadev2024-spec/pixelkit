// Rewrites the precache list in www/sw.js from the files on disk (run after adding files).
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..', 'www');
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const files = walk(root).map(f => path.relative(root, f).split(path.sep).join('/')).filter(f => f !== 'sw.js' && f !== 'config.js').sort();
const ver = 'pixelkit-' + Date.now().toString(36);
let sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
sw = sw.replace(/const CACHE = .*?;/, `const CACHE = '${ver}';`).replace(/const FILES = \[[\s\S]*?\];/, 'const FILES = ' + JSON.stringify(['./'].concat(files)) + ';');
fs.writeFileSync(path.join(root, 'sw.js'), sw);
console.log('precache', files.length, 'files');
