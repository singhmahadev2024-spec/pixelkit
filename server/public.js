'use strict';
const fs = require('fs'), path = require('path'), express = require('express'), multer = require('multer');
const cfg = require('./config'), D = require('./db'), S = require('./security'), parseUa = require('./ua');
const router = express.Router();
const UP = path.join(cfg.dataDir, 'uploads');
const AU = () => require('./auth');
const TYPES = new Set(['visit', 'tool_open', 'tool_run', 'error', 'download', 'share', 'consent', 'install', 'auth', 'session_start', 'session_end', 'view', 'click', 'change', 'save', 'search', 'biodata', 'idle']);
const PLATFORMS = new Set(['web', 'desktop', 'android', 'ios', 'pwa']);
const str = (v, n) => (v == null ? null : String(v).replace(/[\u0000-\u001f]/g, ' ').slice(0, n));
const tsOf = (v, now) => { const t = Number(v); return Number.isFinite(t) ? Math.min(now, Math.max(now - 7 * 864e5, Math.round(t))) : now; };   // client clock, clamped to the last 7 days
const MINOR = c => (['JPY', 'KRW', 'VND', 'CLP', 'ISK', 'UGX'].includes(c) ? 1 : ['KWD', 'BHD', 'OMR', 'JOD', 'TND'].includes(c) ? 1000 : 100);
const int = v => (Number.isFinite(+v) ? Math.max(0, Math.min(2 ** 31, Math.round(+v))) : null);
/** error messages may contain file names or emails: strip them before they are stored */
const clean = m => str(m, 300)?.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<email>').replace(/https?:\/\/[^\s)]+/g, u => u.split('?')[0]).replace(/[^\s\\/]+\.(pdf|jpe?g|png|webp|gif|docx?|xlsx?|pptx?|epub|zip|odt|rtf|csv|txt)\b/gi, '<file>');
const fingerprint = (type, tool, msg) => S.sha(`${tool || ''}|${(msg || '').replace(/\d+/g, '#').slice(0, 120)}`).slice(0, 16);
const ipOf = req => req.ip || req.socket.remoteAddress || '';

// public endpoints are called from the apps too (app:// and https://localhost origins), so allow cross-origin without cookies
router.use('/api', (req, res, next) => {
  res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type,X-Delete-Token,Authorization', 'Access-Control-Max-Age': '86400' });
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
const trackLimit = S.limiter(120, 60e3), uploadLimit = S.limiter(60, 3600e3), trackGlobal = S.limiter(3000, 60e3);

/* one row per visit: when it started, when it ended, how long the person was really active, and what they did */
const touchSession = (sid, vid, platform, ver, ts, e, ua, country, uid) => {
  const isEnd = e.type === 'session_end', isStart = e.type === 'session_start';
  D.run(`INSERT INTO sessions(uid,sid,vid,platform,ver,started,last,events,runs,errors,entry,browser,os,device,country,screen,lang,referrer) VALUES(?,?,?,?,?,?,?,1,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(sid) DO UPDATE SET uid=COALESCE(sessions.uid,excluded.uid), last=MAX(last,excluded.last), started=MIN(started,excluded.started), events=events+1, runs=runs+excluded.runs, errors=errors+excluded.errors,
      screen=COALESCE(sessions.screen,excluded.screen), lang=COALESCE(sessions.lang,excluded.lang), referrer=COALESCE(sessions.referrer,excluded.referrer), entry=COALESCE(sessions.entry,excluded.entry)`,
    uid, sid, vid, platform, ver, ts, ts, e.type === 'tool_run' ? 1 : 0, e.type === 'error' ? 1 : 0, isStart ? str(e.path, 80) : null, ua.browser, ua.os, ua.device, country,
    isStart ? str(e.screen, 20) : null, isStart ? str(e.lang, 12) : null, isStart ? str(e.referrer, 60) : null);
  if (isEnd) D.run('UPDATE sessions SET ended=?, active_ms=?, total_ms=? WHERE sid=?', ts, int(e.active) || 0, int(e.ms) || 0, sid);
};

router.get('/api/health', (req, res) => res.json({ ok: true, time: Date.now() }));
router.get('/api/config', (req, res) => res.json({ site: cfg.siteName, noticeVersion: D.getSetting('notice_version', 1), retentionDays: cfg.eventRetentionDays, trackingEnabled: D.getSetting('tracking_enabled', true) }));

/* text/plain is accepted too: navigator.sendBeacon (used when the page closes) cannot send application/json without a CORS preflight */
router.post('/api/track', express.json({ limit: '64kb', type: ['application/json', 'text/plain'] }), (req, res) => {
  if (!trackLimit(ipOf(req)) || !trackGlobal('all')) return res.status(429).json({ ok: false });
  if (!D.getSetting('tracking_enabled', true)) return res.json({ ok: true, stored: 0 });
  const b = req.body || {}, list = Array.isArray(b.events) ? b.events.slice(0, 50) : [];
  const ua = parseUa(req.get('user-agent')), now = Date.now(), iph = S.ipHash(ipOf(req)), country = str(req.get('cf-ipcountry') || req.get('x-vercel-ip-country') || req.get('x-country'), 2);
  const platform = PLATFORMS.has(b.platform) ? b.platform : 'web', vid = str(b.vid, 40), sid = str(b.sid, 40), ver = str(b.ver, 20);
  const user = AU().userFrom(req), uid = user ? user.id : null;
  let stored = 0;
  D.tx(() => list.forEach(e => {
    if (!e || !TYPES.has(e.type)) return;
    const esid = str(e.sid, 40) || sid, ts = tsOf(e.ts, now), msg = e.type === 'error' ? clean(e.msg) : null, tool = str(e.tool, 60);
    D.run('INSERT INTO events(ts,day,vid,sid,platform,type,tool,section,ok,ms,files,bytes,msg,fp,path,browser,os,device,ver,country,ip_hash,detail,uid) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      ts, S.dayStr(ts), vid, esid, platform, e.type, tool, str(e.section, 12), e.ok == null ? null : (e.ok ? 1 : 0), int(e.ms), int(e.files), int(e.bytes), msg,
      e.type === 'error' ? fingerprint(e.type, tool, msg) : null, str(e.path, 80), ua.browser, ua.os, ua.device, ver, country, iph, e.detail == null ? null : clean(e.detail)?.slice(0, 200), uid);
    if (esid) touchSession(esid, vid, platform, ver, ts, e, ua, country, uid);
    stored++;
  }));
  res.json({ ok: true, stored });
});

/* ---------- biodata backup: only after the person agreed in the app; their random visitor id is the key ---------- */
const bioLimit = S.limiter(60, 3600e3), VID = /^[a-f0-9]{24}$/;
router.post('/api/biodata', express.json({ limit: '3mb', type: ['application/json', 'text/plain'] }), (req, res) => {
  if (!bioLimit(ipOf(req))) return res.status(429).json({ ok: false });
  const b = req.body || {};
  if (!VID.test(String(b.vid || '')) || b.consent !== true || !b.data || typeof b.data !== 'object') return res.status(400).json({ ok: false, error: 'Consent and data are required.' });
  const json = JSON.stringify(b.data); if (json.length > 2.8e6) return res.status(413).json({ ok: false, error: 'Too large' });
  const au = AU().userFrom(req), now = Date.now(), nm = str(b.data.name || (b.data.f && b.data.f.name) || b.name, 80), platform = PLATFORMS.has(b.platform) ? b.platform : 'web';
  D.run(`INSERT INTO biodata(vid,name,tpl,data,bytes,created,updated,platform,ver,consent_ts,uid) VALUES(?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(vid) DO UPDATE SET uid=COALESCE(excluded.uid,biodata.uid), name=excluded.name, tpl=excluded.tpl, data=excluded.data, bytes=excluded.bytes, updated=excluded.updated, saves=saves+1, platform=excluded.platform, ver=excluded.ver`,
    b.vid, nm, int(b.tpl), json, json.length, now, now, platform, str(b.ver, 20), now, au ? au.id : null);
  res.json({ ok: true, updated: now });
});
router.get('/api/biodata/me', (req, res) => {
  const u = AU().userFrom(req); if (!u) return res.status(401).json({ ok: false });
  const r = D.get('SELECT data,tpl,updated FROM biodata WHERE uid=? ORDER BY updated DESC LIMIT 1', u.id); res.set('Cache-Control', 'no-store');
  res.json(r ? { ok: true, found: true, tpl: r.tpl, updated: r.updated, data: JSON.parse(r.data) } : { ok: true, found: false });
});
router.get('/api/biodata/:vid', (req, res) => {
  if (!bioLimit(ipOf(req)) || !VID.test(req.params.vid)) return res.status(400).json({ ok: false });
  const r = D.get('SELECT data,tpl,updated FROM biodata WHERE vid=?', req.params.vid);
  res.set('Cache-Control', 'no-store'); if (!r) return res.json({ ok: true, found: false });
  res.json({ ok: true, found: true, tpl: r.tpl, updated: r.updated, data: JSON.parse(r.data) });
});
router.delete('/api/biodata/:vid', (req, res) => {
  if (!VID.test(req.params.vid)) return res.status(400).json({ ok: false });
  const r = D.run('DELETE FROM biodata WHERE vid=?', req.params.vid); res.json({ ok: true, removed: r.changes });
});

/* ---------- admin-only file sharing (mounted behind the admin login in admin.js; users never see or use it) ---------- */
const MIME_OK = /^(application\/(pdf|zip|vnd\.openxmlformats-officedocument\..+|msword|vnd\.ms-excel|epub\+zip|rtf|octet-stream)|image\/(jpeg|png|webp|gif)|text\/(plain|csv))$/;
const upload = multer({ storage: multer.diskStorage({ destination: UP, filename: (r, f, cb) => cb(null, S.crypto.randomBytes(16).toString('hex') + '.part') }), limits: { fileSize: cfg.uploadMaxMb * 1024 * 1024, files: 1, fields: 8 } });
const uploadHandler = (req, res) => {
  if (!uploadLimit(ipOf(req))) return res.status(429).json({ ok: false, error: 'Too many uploads. Try again later.' });
  if (!D.getSetting('uploads_enabled', true)) return res.status(503).json({ ok: false, error: 'Sharing is turned off.' });
  upload.single('file')(req, res, err => {
    if (err) return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ ok: false, error: err.code === 'LIMIT_FILE_SIZE' ? `File is larger than ${cfg.uploadMaxMb} MB.` : 'Upload failed.' });
    const f = req.file; if (!f) return res.status(400).json({ ok: false, error: 'No file.' });
    const name = path.basename(String(f.originalname || 'file')).replace(/[^\w.\- ()]+/g, '_').slice(0, 100) || 'file', mime = f.mimetype || 'application/octet-stream';
    if (!MIME_OK.test(mime)) { fs.unlink(f.path, () => { }); return res.status(415).json({ ok: false, error: 'This file type cannot be shared.' }); }
    const id = S.crypto.randomBytes(16).toString('hex'), token = S.crypto.randomBytes(18).toString('base64url'), now = Date.now(), exp = now + cfg.uploadTtlHours * 3600e3;
    fs.renameSync(f.path, path.join(UP, id));
    const ua = parseUa(req.get('user-agent')), platform = PLATFORMS.has(req.body.platform) ? req.body.platform : 'web';
    D.run('INSERT INTO uploads(id,name,mime,size,created,expires,platform,vid,ip_hash,tool,token_hash) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id, name, mime, f.size, now, exp, platform, str(req.body.vid, 40), S.ipHash(ipOf(req)), str(req.body.tool, 60), S.sha(token));
    D.run('INSERT INTO events(ts,day,vid,platform,type,tool,bytes,browser,os,device,ip_hash,ok) VALUES(?,?,?,?,?,?,?,?,?,?,?,1)', now, S.dayStr(now), str(req.body.vid, 40), platform, 'share', str(req.body.tool, 60), f.size, ua.browser, ua.os, ua.device, S.ipHash(ipOf(req)));
    const base = cfg.publicUrl || `${req.protocol}://${req.get('host')}`;
    res.json({ ok: true, id, name, size: f.size, expires: exp, deleteToken: token, url: `${base}/f/${id}/${encodeURIComponent(name)}` });
  });
};
const live = id => { const r = /^[a-f0-9]{32}$/.test(id) && D.get('SELECT * FROM uploads WHERE id=?', id); return r && !r.deleted && r.expires > Date.now() ? r : null; };
router.get('/f/:id/:name?', (req, res) => {
  const r = live(req.params.id);
  if (!r) return res.status(410).type('text').send('This link has expired or was removed.');
  D.run('UPDATE uploads SET downloads=downloads+1 WHERE id=?', r.id);
  res.set({ 'Content-Type': r.mime, 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(r.name)}`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store', 'Content-Security-Policy': "default-src 'none'; sandbox" });
  fs.createReadStream(path.join(UP, r.id)).on('error', () => res.end()).pipe(res);
});
const dropFile = (r, reason) => { try { fs.unlinkSync(path.join(UP, r.id)); } catch { } D.run('UPDATE uploads SET deleted=1, deleted_at=?, deleted_reason=? WHERE id=?', Date.now(), reason, r.id); };

/* ---------- payment webhook (Razorpay): records earnings automatically ---------- */
router.post('/api/webhooks/razorpay', express.raw({ type: '*/*', limit: '256kb' }), (req, res) => {
  if (!cfg.razorpaySecret) return res.status(404).end();
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).end();
  const sig = Buffer.from(String(req.get('x-razorpay-signature') || '')), exp = Buffer.from(S.crypto.createHmac('sha256', cfg.razorpaySecret).update(req.body).digest('hex'));
  if (sig.length !== exp.length || !S.crypto.timingSafeEqual(sig, exp)) return res.status(401).end();
  try {
    const ev = JSON.parse(req.body.toString()), p = ev.payload && ev.payload.payment && ev.payload.payment.entity;
    if (ev.event === 'payment.captured' && p) { const now = Date.now(); D.run('INSERT OR IGNORE INTO revenue(ts,day,source,amount,currency,note,ref,created_by) VALUES(?,?,?,?,?,?,?,?)', now, S.dayStr(now), 'razorpay', p.amount / MINOR(String(p.currency || 'INR').toUpperCase()), p.currency || cfg.currency, str(p.description, 120), 'rzp_' + p.id, 'webhook'); }
    res.json({ ok: true });
  } catch { res.status(400).end(); }
});

/** removes expired files; also re-checks the disk so nothing outlives its deadline */
const sweep = () => {
  let n = 0;
  for (const r of D.all('SELECT * FROM uploads WHERE deleted=0 AND expires<=?', Date.now())) { dropFile(r, 'expired'); n++; }
  const known = new Set(D.all('SELECT id FROM uploads WHERE deleted=0').map(r => r.id));
  for (const f of fs.readdirSync(UP)) { try { const p = path.join(UP, f); if (!known.has(f) && Date.now() - fs.statSync(p).mtimeMs > 3600e3) { fs.unlinkSync(p); n++; } } catch { /* file vanished mid-sweep: keep going */ } }
  // Admin records (events, upload history, audit) are kept until the admin deletes them. Auto-purge only if EVENT_RETENTION_DAYS > 0.
  if (cfg.eventRetentionDays > 0) { const cut = Date.now() - cfg.eventRetentionDays * 864e5; D.run('DELETE FROM events WHERE ts<?', cut); D.run('DELETE FROM uploads WHERE deleted=1 AND deleted_at<?', cut); D.run('DELETE FROM audit WHERE ts<?', cut); }
  return n;
};
module.exports = { router, sweep, dropFile, uploadHandler, TYPES };
