'use strict';
const express = require('express'), compression = require('compression'), path = require('path'), cfg = require('./config');
const D = require('./db'), P = require('./public'), A = require('./admin'), AU = require('./auth');
const app = express();
app.set('trust proxy', /^\d+$/.test(cfg.trustProxy) ? +cfg.trustProxy : cfg.trustProxy);
app.disable('x-powered-by');
app.use(compression());
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', 'X-Frame-Options': req.path.startsWith('/admin') ? 'DENY' : 'SAMEORIGIN' });
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=15552000');
  next();
});
app.use(P.router);
app.use(AU.router);
app.use(A.router);
/* admin panel: its own page with a strict content-security-policy (no inline script) */
const adminCsp = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
app.use('/admin', (req, res, next) => { res.set({ 'Content-Security-Policy': adminCsp, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }); next(); }, express.static(cfg.adminDir, { index: 'index.html', redirect: true }));
/* the website itself: the same files the desktop and Android apps bundle */
app.use(express.static(cfg.wwwDir, { setHeaders: (res, p) => { if (/(index\.html|sw\.js|manifest\.json|config\.js)$/.test(p)) res.set('Cache-Control', 'no-cache'); else if (/\/(vendor|fonts)\//.test(p)) res.set('Cache-Control', 'public, max-age=31536000, immutable'); else res.set('Cache-Control', 'public, max-age=3600'); } }));
app.get('/robots.txt', (req, res) => res.type('text').send('User-agent: *\nDisallow: /admin\nDisallow: /api\nDisallow: /f/\n'));
app.use((req, res) => res.status(404).type('text').send('Not found'));
app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'Server error' }); });
const sweepNow = () => { try { const n = P.sweep(); if (n) console.log(`[sweep] removed ${n} expired file(s)`); } catch (e) { console.error('[sweep]', e); } };
if (require.main === module) {
  sweepNow(); setInterval(sweepNow, 60e3).unref();
  app.listen(cfg.port, () => console.log(`Sutrapix server on http://localhost:${cfg.port}   admin: /admin   data: ${cfg.dataDir}`));
}
module.exports = { app, sweepNow };
