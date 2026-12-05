'use strict';
/* Central, testable constants + content-security-policy for the desktop shell. */
const path = require('path'), fs = require('fs');
const ROOT = path.join(__dirname, '..', '..');
const WWW = path.join(ROOT, 'www');
const SCHEME = 'app', HOST = 'sutrapix', ORIGIN = `${SCHEME}://${HOST}`;
const FILE_EXT = /\.(pdf|jpe?g|png|webp|gif|bmp|avif|heic|heif|jfif|docx?|odt|rtf|xlsx?|xlsm|csv|pptx|epub)$/i;
const MIME = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', avif: 'image/avif', heic: 'image/heic', heif: 'image/heif', csv: 'text/csv' };
const MAX_OPEN_BYTES = 300 * 1024 * 1024, MAX_SAVE_BYTES = 2 * 1024 * 1024 * 1024;

/** server the app reports to: env SUTRAPIX_API, else www/config.js. Empty = fully offline. */
function readConfig() {
  let api = process.env.SUTRAPIX_API || '', updateUrl = process.env.SUTRAPIX_UPDATE_URL || '', version = '', repo = process.env.SUTRAPIX_REPO || '';
  try { const t = fs.readFileSync(path.join(WWW, 'config.js'), 'utf8'); if (!api) api = (/api:\s*"([^"]*)"/.exec(t) || [])[1] || ''; if (!updateUrl) updateUrl = (/updateUrl:\s*"([^"]*)"/.exec(t) || [])[1] || ''; if (!repo) repo = (/repo:\s*"([^"]*)"/.exec(t) || [])[1] || ''; } catch { }
  return { api: api.replace(/\/$/, ''), updateUrl, version, repo };
}
/** strict CSP: no remote scripts, no eval. 'wasm-unsafe-eval' + blob workers are needed by OCR/PDF engines. */
function csp(api) {
  const conn = ["'self'", 'blob:', 'data:', 'https://cdn.jsdelivr.net', 'https://raw.githubusercontent.com'].concat(/^https?:\/\//.test(api) ? [api] : []).join(' ');
  return ["default-src 'none'", "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:", "worker-src 'self' blob:", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self' data:", `connect-src ${conn}`, "media-src 'self' blob:", "frame-src blob:", "object-src 'none'", "base-uri 'none'", "form-action 'none'"].join('; ');
}
module.exports = { ROOT, WWW, SCHEME, HOST, ORIGIN, FILE_EXT, MIME, MAX_OPEN_BYTES, MAX_SAVE_BYTES, readConfig, csp };
