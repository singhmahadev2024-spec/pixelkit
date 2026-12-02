'use strict';
/* Reading files handed to the app by the OS (double-click, "Open with", command line, File > Open). */
const fs = require('fs'), path = require('path');
const { FILE_EXT, MIME, MAX_OPEN_BYTES } = require('./config');
const pickFiles = argv => argv.filter(a => a && !a.startsWith('-') && FILE_EXT.test(a) && fs.existsSync(a) && fs.statSync(a).isFile());
async function readFiles(paths) {
  const out = [];
  for (const p of paths) {
    try { const st = await fs.promises.stat(p); if (!st.isFile() || st.size > MAX_OPEN_BYTES) continue; const ext = path.extname(p).slice(1).toLowerCase(); out.push({ name: path.basename(p), bytes: new Uint8Array(await fs.promises.readFile(p)), type: MIME[ext] || '' }); } catch { }
  }
  return out;
}
module.exports = { pickFiles, readFiles };
