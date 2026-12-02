'use strict';
const fs = require('fs'), path = require('path');
const safeName = n => { const b = path.basename(String(n || 'file')).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/^\.+/, '').slice(0, 120); return b || 'file'; };
const freeName = (dir, name) => { let p = path.join(dir, name); if (!fs.existsSync(p)) return p; const ext = path.extname(name), base = path.basename(name, ext); for (let i = 1; i < 1000; i++) { p = path.join(dir, `${base} (${i})${ext}`); if (!fs.existsSync(p)) return p; } return path.join(dir, `${base}_${Date.now()}${ext}`); };
const isDir = p => { try { return !!p && fs.statSync(p).isDirectory(); } catch { return false; } };


module.exports = { safeName, freeName, isDir };
