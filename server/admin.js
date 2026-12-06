'use strict';
const express = require('express'), cfg = require('./config'), D = require('./db'), S = require('./security'), P = require('./public');
const router = express.Router();
const COOKIE = 'pk_admin', TTL = 12 * 3600e3;
const ipOf = req => req.ip || '';
const loginFails = S.limiter(6, 15 * 60e3);
/* a short fingerprint of the current password: changing the password invalidates every older session */
const pv = a => S.sha(a.hash).slice(0, 12);
const DUMMY = S.hashPassword('not-a-real-password');   // so a wrong user name costs the same time as a wrong password

/* admin account: created on first start (from ADMIN_PASSWORD, or a random password printed once) */
function ensureAdmin() {
  if (D.getSetting('admin')) return;
  let pw = cfg.adminPassword, generated = false;
  if (!pw) { pw = S.crypto.randomBytes(9).toString('base64url'); generated = true; }
  D.setSetting('admin', { user: cfg.adminUser, ...S.hashPassword(pw) });
  if (generated) console.log(`\n  ADMIN LOGIN (shown once)  user: ${cfg.adminUser}   password: ${pw}\n  Change it in Admin > Settings.\n`);
}
ensureAdmin();
const audit = (req, action, detail = '') => D.run('INSERT INTO audit(ts,actor,action,detail,ip_hash) VALUES(?,?,?,?,?)', Date.now(), req.admin ? req.admin.u : '-', action, String(detail).slice(0, 300), S.ipHash(ipOf(req)));

router.use('/admin/api', (req, res, next) => {
  res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  if (req.method !== 'GET' && req.method !== 'HEAD' && !/^application\/json/.test(req.get('content-type') || '') && req.path !== '/upload') return res.status(415).json({ error: 'JSON only' });
  next();
}, express.json({ limit: '100kb' }));

router.post('/admin/api/login', (req, res) => {
  const key = ipOf(req); const a = D.getSetting('admin'), b = req.body || {};
  if (!loginFails(key)) return res.status(429).json({ error: 'Too many attempts. Wait 15 minutes.' });
  const userOk = !!a && String(b.user || '') === a.user, pwOk = S.verifyPassword(String(b.password || ''), userOk ? a.salt : DUMMY.salt, userOk ? a.hash : DUMMY.hash), ok = userOk && pwOk;
  if (!ok) { req.admin = { u: String(b.user || '?').slice(0, 30) }; audit(req, 'login_failed'); return res.status(401).json({ error: 'Wrong user or password.' }); }
  req.admin = { u: a.user }; audit(req, 'login');
  const tok = S.sign({ u: a.user, pv: pv(a) }, TTL);
  res.set('Set-Cookie', `${COOKIE}=${encodeURIComponent(tok)}; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=${TTL / 1000}${req.secure ? '; Secure' : ''}`);
  res.json({ ok: true, user: a.user });
});
router.post('/admin/api/logout', (req, res) => { res.set('Set-Cookie', `${COOKIE}=; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=0`); res.json({ ok: true }); });

const auth = (req, res, next) => {
  const o = S.verify(S.parseCookies(req.get('cookie'))[COOKIE]);
  const cur = D.getSetting('admin');
  if (!o || !cur || o.pv !== pv(cur)) return res.status(401).json({ error: 'Login required' });
  req.admin = o; next();
};
router.use('/admin/api', auth);
router.get('/admin/api/me', (req, res) => res.json({ user: req.admin.u, site: cfg.siteName, currency: D.getSetting('currency', cfg.currency), uploadTtlHours: cfg.uploadTtlHours }));

const days = req => Math.max(1, Math.min(365, parseInt(req.query.days, 10) || 30));
const fromDay = n => S.dayStr(Date.now() - (n - 1) * 864e5);
const dayList = n => Array.from({ length: n }, (_, i) => S.dayStr(Date.now() - (n - 1 - i) * 864e5));

router.get('/admin/api/overview', (req, res) => {
  const n = days(req), f = fromDay(n), today = S.dayStr(), now = Date.now();
  const one = (sql, ...a) => (D.get(sql, ...a) || {}).c || 0;
  const vis = d => one("SELECT COUNT(DISTINCT vid) c FROM events WHERE day>=? AND vid IS NOT NULL", d);
  const runs = D.all("SELECT day, COUNT(*) runs, SUM(ok=0) fails FROM events WHERE type='tool_run' AND day>=? GROUP BY day", f);
  const visits = D.all("SELECT day, COUNT(*) visits, COUNT(DISTINCT vid) visitors FROM events WHERE type='visit' AND day>=? GROUP BY day", f);
  const errs = D.all("SELECT day, COUNT(*) errors FROM events WHERE type='error' AND day>=? GROUP BY day", f);
  const rev = D.all('SELECT day, SUM(amount) amount FROM revenue WHERE day>=? GROUP BY day', f);
  const shares = D.all("SELECT day, COUNT(*) shares FROM events WHERE type='share' AND day>=? GROUP BY day", f);
  const idx = (a, k) => Object.fromEntries(a.map(r => [r.day, r]));
  const R = idx(runs), V = idx(visits), E = idx(errs), M = idx(rev), H = idx(shares);
  const series = dayList(n).map(d => ({ day: d, visitors: (V[d] || {}).visitors || 0, visits: (V[d] || {}).visits || 0, runs: (R[d] || {}).runs || 0, fails: (R[d] || {}).fails || 0, errors: (E[d] || {}).errors || 0, shares: (H[d] || {}).shares || 0, revenue: (M[d] || {}).amount || 0 }));
  const month = today.slice(0, 7);
  const up = D.get('SELECT COUNT(*) c, COALESCE(SUM(size),0) b FROM uploads WHERE deleted=0') ;
  res.json({
    days: n, currency: D.getSetting('currency', cfg.currency),
    cards: {
      activeNow: one("SELECT COUNT(DISTINCT vid) c FROM events WHERE ts>=? AND vid IS NOT NULL", now - 5 * 60e3),
      visitorsToday: vis(today), visitors7: vis(fromDay(7)), visitors30: vis(fromDay(30)), visitorsAll: one('SELECT COUNT(DISTINCT vid) c FROM events WHERE vid IS NOT NULL'),
      visitsToday: one("SELECT COUNT(*) c FROM events WHERE type='visit' AND day=?", today), visitsPeriod: one("SELECT COUNT(*) c FROM events WHERE type='visit' AND day>=?", f),
      runsToday: one("SELECT COUNT(*) c FROM events WHERE type='tool_run' AND day=?", today), runsPeriod: series.reduce((a, r) => a + r.runs, 0), failsPeriod: series.reduce((a, r) => a + r.fails, 0),
      errorsPeriod: series.reduce((a, r) => a + r.errors, 0), openErrors: one("SELECT COUNT(DISTINCT e.fp) c FROM events e LEFT JOIN error_status s ON s.fp=e.fp WHERE e.type='error' AND e.day>=? AND COALESCE(s.resolved,0)=0", f),
      uploadsActive: up.c, uploadsBytes: up.b, uploadsTotal: one('SELECT COUNT(*) c FROM uploads'), uploadsDeleted: one('SELECT COUNT(*) c FROM uploads WHERE deleted=1'),
      revenueToday: (D.get('SELECT COALESCE(SUM(amount),0) s FROM revenue WHERE day=?', today) || {}).s || 0, revenueMonth: (D.get('SELECT COALESCE(SUM(amount),0) s FROM revenue WHERE day LIKE ?', month + '%') || {}).s || 0,
      revenuePeriod: series.reduce((a, r) => a + r.revenue, 0), revenueTotal: (D.get('SELECT COALESCE(SUM(amount),0) s FROM revenue') || {}).s || 0
    },
    series,
    platforms: D.all("SELECT platform, COUNT(DISTINCT vid) visitors, SUM(type='tool_run') runs FROM events WHERE day>=? GROUP BY platform ORDER BY visitors DESC", f),
    topTools: D.all("SELECT tool, COUNT(*) runs, SUM(ok=0) fails FROM events WHERE type='tool_run' AND day>=? AND tool IS NOT NULL GROUP BY tool ORDER BY runs DESC LIMIT 8", f)
  });
});

router.get('/admin/api/tools', (req, res) => {
  const f = fromDay(days(req));
  const rows = D.all(`SELECT tool, MAX(section) section, COUNT(*) runs, SUM(ok=1) ok, SUM(ok=0) fails, CAST(AVG(ms) AS INTEGER) avg_ms, MAX(ms) max_ms, COALESCE(SUM(files),0) files, COALESCE(SUM(bytes),0) bytes, COUNT(DISTINCT vid) users, MAX(ts) last_ts
    FROM events WHERE type='tool_run' AND day>=? AND tool IS NOT NULL GROUP BY tool ORDER BY runs DESC LIMIT 500`, f);
  const opens = Object.fromEntries(D.all("SELECT tool, COUNT(*) c FROM events WHERE type='tool_open' AND day>=? GROUP BY tool", f).map(r => [r.tool, r.c]));
  const bySec = D.all("SELECT section, COUNT(*) runs FROM events WHERE type='tool_run' AND day>=? GROUP BY section ORDER BY runs DESC", f);
  const byPlat = D.all("SELECT platform, COUNT(*) runs FROM events WHERE type='tool_run' AND day>=? GROUP BY platform ORDER BY runs DESC", f);
  res.json({ rows: rows.map(r => ({ ...r, opens: opens[r.tool] || 0 })), bySection: bySec, byPlatform: byPlat });
});

router.get('/admin/api/errors', (req, res) => {
  const f = fromDay(days(req)), st = req.query.status;
  let rows = D.all(`SELECT e.fp, MAX(e.msg) msg, MAX(e.tool) tool, COUNT(*) count, COUNT(DISTINCT e.vid) users, MIN(e.ts) first_ts, MAX(e.ts) last_ts, GROUP_CONCAT(DISTINCT e.platform) platforms, GROUP_CONCAT(DISTINCT e.browser) browsers,
      MAX(e.ver) ver, COALESCE(s.resolved,0) resolved, s.note note FROM events e LEFT JOIN error_status s ON s.fp=e.fp WHERE e.type='error' AND e.day>=? GROUP BY e.fp ORDER BY last_ts DESC LIMIT 300`, f);
  if (st === 'open') rows = rows.filter(r => !r.resolved); else if (st === 'resolved') rows = rows.filter(r => r.resolved);
  const trend = D.all("SELECT day, COUNT(*) errors FROM events WHERE type='error' AND day>=? GROUP BY day", f);
  res.json({ rows, trend });
});
router.post('/admin/api/errors/resolve', (req, res) => {
  const { fp, resolved, note } = req.body || {}; if (!/^[a-f0-9]{16}$/.test(fp || '')) return res.status(400).json({ error: 'bad fp' });
  D.run('INSERT INTO error_status(fp,resolved,note,ts) VALUES(?,?,?,?) ON CONFLICT(fp) DO UPDATE SET resolved=excluded.resolved, note=excluded.note, ts=excluded.ts', fp, resolved ? 1 : 0, String(note || '').slice(0, 200), Date.now());
  audit(req, resolved ? 'error_resolved' : 'error_reopened', fp); res.json({ ok: true });
});

router.get('/admin/api/uploads', (req, res) => {
  const state = req.query.state === 'all' ? '' : 'WHERE deleted=0';
  const rows = D.all(`SELECT id,name,mime,size,created,expires,platform,tool,downloads,deleted,deleted_at,deleted_reason,ip_hash FROM uploads ${state} ORDER BY created DESC LIMIT 500`);
  const t = D.get('SELECT COUNT(*) total, COALESCE(SUM(size),0) bytes_total, SUM(deleted=0) active, COALESCE(SUM(CASE WHEN deleted=0 THEN size END),0) bytes_active, SUM(deleted_reason=\'expired\') expired, SUM(deleted_reason=\'user\') by_user, SUM(deleted_reason=\'admin\') by_admin, COALESCE(SUM(downloads),0) downloads FROM uploads');
  res.json({ rows, totals: t, ttlHours: cfg.uploadTtlHours, maxMb: cfg.uploadMaxMb, enabled: D.getSetting('uploads_enabled', true) });
});
router.post('/admin/api/upload', P.uploadHandler);
router.delete('/admin/api/uploads/:id', (req, res) => {
  const r = D.get('SELECT * FROM uploads WHERE id=? AND deleted=0', String(req.params.id));
  if (!r) return res.status(404).json({ error: 'Not found' });
  P.dropFile(r, 'admin'); audit(req, 'upload_deleted', r.id); res.json({ ok: true });
});
router.post('/admin/api/uploads/clear-history', (req, res) => { const r = D.run('DELETE FROM uploads WHERE deleted=1'); audit(req, 'upload_history_cleared', r.changes); res.json({ ok: true, removed: r.changes }); });
/* admin-only deletion of recorded data: nothing is removed from the admin panel unless the admin asks for it here */
router.post('/admin/api/data/purge', (req, res) => {
  const { what, olderThanDays, all } = req.body || {}, n = Number(olderThanDays), d = Math.floor(n), cut = Date.now() - d * 864e5;
  if (all !== true && !(Number.isInteger(n) && n >= 1 && n <= 3650)) return res.status(400).json({ error: 'Enter a number of days (1 or more), or choose Delete all.' });
  if (what === 'events') { if (all === true) D.run('DELETE FROM sessions'); else D.run('DELETE FROM sessions WHERE last<?', cut); const r = all === true ? D.run('DELETE FROM events') : D.run('DELETE FROM events WHERE ts<?', cut); D.run('DELETE FROM error_status WHERE fp NOT IN (SELECT fp FROM events WHERE fp IS NOT NULL)'); audit(req, 'events_purged', `older than ${d} days: ${r.changes}`); return res.json({ ok: true, removed: r.changes }); }
  if (what === 'audit') { const r = all === true ? D.run('DELETE FROM audit') : D.run('DELETE FROM audit WHERE ts<?', cut); return res.json({ ok: true, removed: r.changes }); }
  res.status(400).json({ error: 'Unknown data set' });
});
router.post('/admin/api/uploads/purge', (req, res) => { let n = 0; for (const r of D.all('SELECT * FROM uploads WHERE deleted=0')) { P.dropFile(r, 'admin'); n++; } audit(req, 'uploads_purged', n); res.json({ ok: true, deleted: n }); });

router.get('/admin/api/visitors', (req, res) => {
  const n = days(req), f = fromDay(n), tot = (D.get('SELECT COUNT(DISTINCT vid) c FROM events WHERE day>=? AND vid IS NOT NULL', f) || {}).c || 0;
  const first = D.all('SELECT vid, MIN(day) d FROM events WHERE vid IS NOT NULL GROUP BY vid HAVING d>=?', f).length;
  const grp = (col, lim = 8) => D.all(`SELECT COALESCE(${col},'unknown') name, COUNT(DISTINCT vid) visitors, COUNT(*) events FROM events WHERE day>=? AND vid IS NOT NULL GROUP BY 1 ORDER BY visitors DESC LIMIT ${lim}`, f);
  res.json({
    total: tot, newVisitors: first, returning: Math.max(0, tot - first),
    daily: D.all("SELECT day, COUNT(DISTINCT vid) visitors, COUNT(*) visits FROM events WHERE type='visit' AND day>=? GROUP BY day ORDER BY day DESC", f),
    browsers: grp('browser'), os: grp('os'), devices: grp('device'), platforms: grp('platform'), countries: grp('country', 12), versions: grp('ver'),
    pages: D.all("SELECT COALESCE(path,'/') name, COUNT(*) visits FROM events WHERE type='visit' AND day>=? GROUP BY 1 ORDER BY visits DESC LIMIT 10", f),
    hours: D.all("SELECT CAST(strftime('%H', (ts+19800000)/1000, 'unixepoch') AS INTEGER) h, COUNT(*) c FROM events WHERE type='visit' AND day>=? GROUP BY h ORDER BY h", f)
  });
});
router.get('/admin/api/events', (req, res) => {
  const type = req.query.type && /^[a-z_]+$/.test(req.query.type) ? req.query.type : null, lim = Math.max(1, Math.min(200, parseInt(req.query.limit, 10) || 60));
  res.json({ rows: D.all(`SELECT id,ts,type,tool,detail,platform,ok,ms,files,bytes,msg,browser,os,device,ver,country FROM events ${type ? 'WHERE type=?' : ''} ORDER BY id DESC LIMIT ${lim}`, ...(type ? [type] : [])) });
});

/* ---------- accounts ---------- */
router.get('/admin/api/accounts', (req, res) => {
  const rows = D.all(`SELECT u.id,u.email,u.name,u.created,u.last_login,u.logins,u.disabled,u.signup_via,u.platform,u.country,
    (SELECT GROUP_CONCAT(provider) FROM identities i WHERE i.uid=u.id) providers, (u.pw_hash IS NOT NULL) has_pw,
    (SELECT COUNT(*) FROM sessions s WHERE s.uid=u.id) sessions, (SELECT COUNT(*) FROM events e WHERE e.uid=u.id) events, (SELECT COUNT(*) FROM biodata b WHERE b.uid=u.id) has_bio
    FROM users u ORDER BY u.created DESC LIMIT 1000`);
  const t = D.get('SELECT COUNT(*) n, SUM(created>=?) today, SUM(last_login>=?) active7, SUM(disabled=1) disabled FROM users', Date.parse(S.dayStr() + 'T00:00:00+05:30'), Date.now() - 7 * 864e5);
  res.json({ rows, totals: t, by: D.all('SELECT signup_via name, COUNT(*) n FROM users GROUP BY 1 ORDER BY n DESC') });
});
router.get('/admin/api/accounts/:id', (req, res) => {
  const id = String(req.params.id).slice(0, 40), u = D.get('SELECT id,email,name,created,last_login,logins,disabled,signup_via,platform,country FROM users WHERE id=?', id);
  if (!u) return res.status(404).json({ error: 'Not found' });
  res.json({ user: u, identities: D.all('SELECT provider,email,created FROM identities WHERE uid=?', id), sessions: D.all('SELECT * FROM sessions WHERE uid=? ORDER BY started DESC LIMIT 100', id),
    tools: D.all("SELECT tool, COUNT(*) runs, SUM(ok=0) fails FROM events WHERE uid=? AND type='tool_run' AND tool IS NOT NULL GROUP BY tool ORDER BY runs DESC LIMIT 30", id),
    events: D.all('SELECT ts,type,tool,section,ok,ms,msg,detail FROM events WHERE uid=? ORDER BY id DESC LIMIT 300', id) });
});
router.post('/admin/api/accounts/:id/disable', (req, res) => { const d = req.body && req.body.disabled ? 1 : 0; const r = D.run('UPDATE users SET disabled=? WHERE id=?', d, String(req.params.id)); audit(req, d ? 'account_disabled' : 'account_enabled', req.params.id); res.json({ ok: !!r.changes }); });
router.delete('/admin/api/accounts/:id', (req, res) => {
  const id = String(req.params.id); D.tx(() => { D.run('UPDATE events SET uid=NULL WHERE uid=?', id); D.run('UPDATE sessions SET uid=NULL WHERE uid=?', id); D.run('DELETE FROM biodata WHERE uid=?', id); D.run('DELETE FROM identities WHERE uid=?', id); D.run('DELETE FROM users WHERE id=?', id); });
  audit(req, 'account_deleted', id); res.json({ ok: true });
});

/* ---------- sessions, users and saved biodata ---------- */
router.get('/admin/api/sessions', (req, res) => {
  const f = Date.parse(fromDay(days(req)) + 'T00:00:00+05:30'), lim = Math.max(1, Math.min(300, parseInt(req.query.limit, 10) || 100));
  const rows = D.all(`SELECT sid,vid,uid,(SELECT email FROM users u WHERE u.id=sessions.uid) email,platform,ver,started,last,ended,events,runs,errors,active_ms,total_ms,entry,browser,os,device,country,screen,lang,referrer FROM sessions WHERE last>=? ORDER BY last DESC LIMIT ${lim}`, f);
  const t = D.get('SELECT COUNT(*) n, COUNT(DISTINCT vid) users, COALESCE(AVG(NULLIF(active_ms,0)),0) avg_active, COALESCE(AVG(NULLIF(total_ms,0)),0) avg_total, COALESCE(AVG(events),0) avg_events, SUM(ended IS NULL AND last<?) abandoned FROM sessions WHERE last>=?', Date.now() - 30 * 60e3, f);
  res.json({ rows, totals: t, now: Date.now() });
});
router.get('/admin/api/sessions/:sid', (req, res) => {
  const sid = String(req.params.sid).slice(0, 40), s = D.get('SELECT * FROM sessions WHERE sid=?', sid);
  if (!s) return res.status(404).json({ error: 'Not found' });
  res.json({ session: s, events: D.all('SELECT ts,type,tool,section,ok,ms,files,bytes,msg,path,detail FROM events WHERE sid=? ORDER BY ts, id LIMIT 1000', sid) });
});
router.get('/admin/api/users', (req, res) => {
  const f = Date.parse(fromDay(days(req)) + 'T00:00:00+05:30');
  const rows = D.all(`SELECT s.vid, MIN(s.started) first_seen, MAX(s.last) last_seen, COUNT(*) sessions, SUM(s.events) events, SUM(s.runs) runs, SUM(s.errors) errors, COALESCE(SUM(s.active_ms),0) active_ms,
    MAX(s.platform) platform, MAX(s.os) os, MAX(s.browser) browser, MAX(s.country) country, MAX(s.ver) ver, (SELECT name FROM biodata b WHERE b.vid=s.vid) bio_name, (SELECT COUNT(*) FROM biodata b WHERE b.vid=s.vid) has_bio
    FROM sessions s WHERE s.vid IS NOT NULL GROUP BY s.vid HAVING last_seen>=? ORDER BY last_seen DESC LIMIT 300`, f);
  res.json({ rows });
});
router.get('/admin/api/users/:vid', (req, res) => {
  const vid = String(req.params.vid).slice(0, 40);
  res.json({ sessions: D.all('SELECT * FROM sessions WHERE vid=? ORDER BY started DESC LIMIT 100', vid),
    tools: D.all("SELECT tool, COUNT(*) runs, SUM(ok=0) fails FROM events WHERE vid=? AND type='tool_run' AND tool IS NOT NULL GROUP BY tool ORDER BY runs DESC LIMIT 30", vid),
    events: D.all('SELECT ts,type,tool,section,ok,ms,msg,detail FROM events WHERE vid=? ORDER BY id DESC LIMIT 200', vid) });
});
router.get('/admin/api/biodata', (req, res) => {
  const rows = D.all('SELECT vid,name,tpl,bytes,created,updated,saves,platform,ver FROM biodata ORDER BY updated DESC LIMIT 500');
  res.json({ rows, totals: D.get('SELECT COUNT(*) n, COALESCE(SUM(bytes),0) bytes, COALESCE(SUM(saves),0) saves FROM biodata') });
});
router.get('/admin/api/biodata/:vid', (req, res) => {
  const r = D.get('SELECT * FROM biodata WHERE vid=?', String(req.params.vid).slice(0, 40)); if (!r) return res.status(404).json({ error: 'Not found' });
  const data = JSON.parse(r.data); if (data.photo) data.photo = '[photo ' + Math.round(String(data.photo).length / 1024) + ' KB]'; if (data.photoShown) delete data.photoShown;
  audit(req, 'biodata_viewed', r.vid); res.json({ ...r, data });
});
router.get('/admin/api/biodata/:vid/download', (req, res) => {
  const r = D.get('SELECT * FROM biodata WHERE vid=?', String(req.params.vid).slice(0, 40)); if (!r) return res.status(404).end();
  audit(req, 'biodata_downloaded', r.vid);
  res.set({ 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="biodata-${r.vid.slice(0, 8)}.json"` }); res.send(r.data);
});
router.delete('/admin/api/biodata/:vid', (req, res) => { const r = D.run('DELETE FROM biodata WHERE vid=?', String(req.params.vid).slice(0, 40)); audit(req, 'biodata_deleted', req.params.vid); res.json({ ok: !!r.changes }); });

/* ---------- revenue ---------- */
router.get('/admin/api/revenue', (req, res) => {
  const rows = D.all('SELECT * FROM revenue ORDER BY ts DESC LIMIT 1000');
  res.json({
    rows, bySource: D.all('SELECT source, COUNT(*) n, SUM(amount) total FROM revenue GROUP BY source ORDER BY total DESC'),
    byMonth: D.all("SELECT substr(day,1,7) month, SUM(amount) total, COUNT(*) n FROM revenue GROUP BY month ORDER BY month DESC LIMIT 24"),
    webhook: { razorpay: !!cfg.razorpaySecret, url: (cfg.publicUrl || '') + '/api/webhooks/razorpay' }, currency: D.getSetting('currency', cfg.currency)
  });
});
router.post('/admin/api/revenue', (req, res) => {
  const b = req.body || {}, amt = +b.amount, day = /^\d{4}-\d{2}-\d{2}$/.test(b.day || '') ? b.day : S.dayStr();
  if (!Number.isFinite(amt) || amt === 0 || Math.abs(amt) > 1e9) return res.status(400).json({ error: 'Enter an amount' });
  const src = String(b.source || '').trim().slice(0, 40); if (!src) return res.status(400).json({ error: 'Enter a source' });
  const ts = Date.parse(day + 'T12:00:00+05:30');
  const r = D.run('INSERT INTO revenue(ts,day,source,amount,currency,note,ref,created_by) VALUES(?,?,?,?,?,?,?,?)', ts, day, src, amt, String(b.currency || D.getSetting('currency', cfg.currency)).slice(0, 5), String(b.note || '').slice(0, 200), null, req.admin.u);
  audit(req, 'revenue_added', `${src} ${amt}`); res.json({ ok: true, id: r.lastInsertRowid });
});
router.delete('/admin/api/revenue/:id', (req, res) => { const r = D.run('DELETE FROM revenue WHERE id=?', +req.params.id); audit(req, 'revenue_deleted', req.params.id); res.json({ ok: !!r.changes }); });

/* ---------- settings, password, audit, export ---------- */
router.get('/admin/api/settings', (req, res) => res.json({
  trackingEnabled: D.getSetting('tracking_enabled', true), uploadsEnabled: D.getSetting('uploads_enabled', true), currency: D.getSetting('currency', cfg.currency), noticeVersion: D.getSetting('notice_version', 1),
  fixed: { uploadTtlHours: cfg.uploadTtlHours, uploadMaxMb: cfg.uploadMaxMb, eventRetentionDays: cfg.eventRetentionDays, autoPurge: cfg.eventRetentionDays > 0, razorpayWebhook: !!cfg.razorpaySecret }
}));
router.post('/admin/api/settings', (req, res) => {
  const b = req.body || {};
  if (typeof b.trackingEnabled === 'boolean') D.setSetting('tracking_enabled', b.trackingEnabled);
  if (typeof b.uploadsEnabled === 'boolean') D.setSetting('uploads_enabled', b.uploadsEnabled);
  if (b.currency && /^[A-Z]{3}$/.test(b.currency)) D.setSetting('currency', b.currency);
  if (b.bumpNotice) D.setSetting('notice_version', D.getSetting('notice_version', 1) + 1);
  audit(req, 'settings_changed', JSON.stringify(b).slice(0, 200)); res.json({ ok: true });
});
router.post('/admin/api/password', (req, res) => {
  const a = D.getSetting('admin'), { current, next } = req.body || {};
  if (!S.verifyPassword(String(current || ''), a.salt, a.hash)) return res.status(403).json({ error: 'Current password is wrong.' });
  if (String(next || '').length < 10) return res.status(400).json({ error: 'Use at least 10 characters.' });
  const na = { user: a.user, ...S.hashPassword(String(next)) }; D.setSetting('admin', na); audit(req, 'password_changed');
  res.set('Set-Cookie', `${COOKIE}=${encodeURIComponent(S.sign({ u: a.user, pv: pv(na) }, TTL))}; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=${TTL / 1000}${req.secure ? '; Secure' : ''}`); res.json({ ok: true });   // other sessions are now signed out
});
router.get('/admin/api/audit', (req, res) => res.json({ rows: D.all('SELECT ts,actor,action,detail FROM audit ORDER BY id DESC LIMIT 200') }));
router.get('/admin/api/export/:name.csv', (req, res) => {
  const map = { accounts: 'SELECT email,name,signup_via,created,last_login,logins,disabled,platform,country FROM users ORDER BY created DESC', sessions: 'SELECT started,last,ended,vid,platform,ver,events,runs,errors,active_ms,total_ms,entry,browser,os,device,country,screen,lang,referrer FROM sessions ORDER BY last DESC LIMIT 50000', biodata: 'SELECT vid,name,tpl,bytes,created,updated,saves,platform,ver FROM biodata ORDER BY updated DESC', events: 'SELECT ts,type,tool,section,platform,ok,ms,files,bytes,msg,detail,browser,os,device,ver,country FROM events ORDER BY id DESC LIMIT 50000', revenue: 'SELECT day,source,amount,currency,note FROM revenue ORDER BY ts DESC', uploads: 'SELECT name,mime,size,created,expires,platform,downloads,deleted,deleted_reason FROM uploads ORDER BY created DESC' };
  const sql = map[req.params.name]; if (!sql) return res.status(404).end();
  const rows = D.all(sql), cols = rows[0] ? Object.keys(rows[0]) : [];
  const esc = v => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${req.params.name}.csv"` });
  res.send([cols.join(','), ...rows.map(r => cols.map(c => esc(r[c])).join(','))].join('\n')); audit(req, 'export', req.params.name);
});
module.exports = { router };
