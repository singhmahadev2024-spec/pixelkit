'use strict';
/* Tiny JSON settings store in the user-data folder (atomic writes, tolerant of corruption). */
const fs = require('fs'), path = require('path');
class Store {
  constructor(file, defaults) { this.file = file; this.data = { ...defaults }; try { Object.assign(this.data, JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { } }
  get(k, d) { return k in this.data ? this.data[k] : d; }
  set(patch) { Object.assign(this.data, patch); this.flush(); }
  flush() { try { fs.mkdirSync(path.dirname(this.file), { recursive: true }); const t = this.file + '.tmp'; fs.writeFileSync(t, JSON.stringify(this.data, null, 2)); fs.renameSync(t, this.file); } catch (e) { console.error('settings not saved', e.message); } }
}
module.exports = { Store };
