'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), crypto = require('crypto');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-'));
process.env.ADMIN_PASSWORD = 'test-password-123';
process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec';
Object.assign(process.env, { GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'sec', OAUTH_GOOGLE_TOKEN: 'http://127.0.0.1:39871/token', OAUTH_GOOGLE_INFO: 'http://127.0.0.1:39871/userinfo' });
const test = require('node:test'), assert = require('node:assert/strict');
const { app, sweepNow } = require('../index'); const D = require('../db');
let base, srv, cookie = '';
test.before(() => new Promise(r => { srv = app.listen(0, () => { base = 'http://127.0.0.1:' + srv.address().port; r(); }); }));
test.after(() => srv.close());
const j = async (p, o = {}) => { const r = await fetch(base + p, { ...o, headers: { 'content-type': 'application/json', cookie, ...(o.headers || {}) } }); let b; try { b = await r.clone().json(); } catch { b = null; } return { r, b }; };

test('tracking accepts events and sanitizes errors', async () => {
  const ev = [{ type: 'visit', path: '/' }, { type: 'tool_run', tool: 'compress-pdf', section: 'pdf', ok: 1, ms: 120, files: 1, bytes: 1000 }, { type: 'error', tool: 'merge', msg: 'fail for me@x.com at https://a.b/c?token=1' }, { type: 'bogus' }];
  const { r, b } = await j('/api/track', { method: 'POST', body: JSON.stringify({ vid: 'v1', sid: 's1', platform: 'android', ver: '1.0', events: ev }) });
  assert.equal(r.status, 200); assert.equal(b.stored, 3);
  const e = D.get("SELECT msg FROM events WHERE type='error'"); assert.ok(!/me@x\.com|token=1/.test(e.msg), e.msg);
});
test('admin requires login', async () => {
  assert.equal((await j('/admin/api/overview')).r.status, 401);
  assert.equal((await j('/admin/api/login', { method: 'POST', body: JSON.stringify({ user: 'admin', password: 'nope' }) })).r.status, 401);
  const { r } = await j('/admin/api/login', { method: 'POST', body: JSON.stringify({ user: 'admin', password: 'test-password-123' }) });
  assert.equal(r.status, 200); cookie = r.headers.get('set-cookie').split(';')[0];
});
test('overview/tools/errors reflect tracked data', async () => {
  const o = (await j('/admin/api/overview')).b; assert.ok(o.cards.visitorsToday >= 1); assert.ok(o.cards.runsToday >= 1);
  const t = (await j('/admin/api/tools')).b; assert.equal(t.rows[0].tool, 'compress-pdf');
  const e = (await j('/admin/api/errors')).b; assert.equal(e.rows.length, 1);
  assert.ok((await j('/admin/api/errors/resolve', { method: 'POST', body: JSON.stringify({ fp: e.rows[0].fp, resolved: true }) })).b.ok);
  assert.equal((await j('/admin/api/errors?status=open')).b.rows.length, 0);
});
let up;
test('uploads are admin-only: public route gone, admin upload/expiry/delete work', async () => {
  const mk = (type, n) => { const fd = new FormData(); fd.append('file', new Blob(['%PDF-1.4 hello'], { type }), n); return fd; };
  assert.ok([404, 401].includes((await fetch(base + '/api/upload', { method: 'POST', body: mk('application/pdf', 'a.pdf') })).status), 'public upload must not exist');
  assert.equal((await fetch(base + '/admin/api/upload', { method: 'POST', body: mk('application/pdf', 'a.pdf') })).status, 401);
  const r = await fetch(base + '/admin/api/upload', { method: 'POST', headers: { cookie }, body: mk('application/pdf', 'a.pdf') }); up = await r.json();
  assert.equal(r.status, 200); assert.ok(up.id && up.url && up.expires);
  assert.ok(Math.abs(up.expires - Date.now() - 3600e3) < 60e3);
  const d = await fetch(base + '/f/' + up.id + '/a.pdf'); assert.equal(d.status, 200); assert.equal(d.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await fetch(base + '/admin/api/upload', { method: 'POST', headers: { cookie }, body: mk('application/x-msdownload', 'a.exe') })).status >= 400, true);
  D.run('UPDATE uploads SET expires=? WHERE id=?', Date.now() - 1000, up.id); sweepNow();
  assert.equal((await fetch(base + '/f/' + up.id)).status, 410);
  const u2 = await (await fetch(base + '/admin/api/upload', { method: 'POST', headers: { cookie }, body: mk('application/pdf', 'b.pdf') })).json();
  assert.equal((await j('/admin/api/uploads/' + u2.id, { method: 'DELETE' })).b.ok, true);
  const l = (await j('/admin/api/uploads?state=all')).b; assert.equal(l.totals.expired, 1); assert.equal(l.totals.by_admin, 1);
});
test('revenue: manual + signed webhook (idempotent)', async () => {
  assert.ok((await j('/admin/api/revenue', { method: 'POST', body: JSON.stringify({ source: 'Ads', amount: 250 }) })).b.ok);
  const body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_1', amount: 49900, currency: 'INR', description: 'Pro' } } } });
  const sig = crypto.createHmac('sha256', 'whsec').update(body).digest('hex');
  const post = s => fetch(base + '/api/webhooks/razorpay', { method: 'POST', headers: { 'content-type': 'application/json', 'x-razorpay-signature': s }, body });
  assert.equal((await post('bad')).status >= 400, true);
  assert.equal((await post(sig)).status, 200); assert.equal((await post(sig)).status, 200);
  const rv = (await j('/admin/api/revenue')).b; assert.equal(rv.rows.length, 2); assert.equal(rv.rows.reduce((a, x) => a + x.amount, 0), 749);
});
test('settings: tracking off stops collection; csv export safe', async () => {
  await j('/admin/api/settings', { method: 'POST', body: JSON.stringify({ trackingEnabled: false }) });
  const n = D.get('SELECT COUNT(*) c FROM events').c;
  await j('/api/track', { method: 'POST', body: JSON.stringify({ vid: 'v2', events: [{ type: 'visit' }] }) });
  assert.equal(D.get('SELECT COUNT(*) c FROM events').c, n);
  await j('/admin/api/settings', { method: 'POST', body: JSON.stringify({ trackingEnabled: true }) });
  const c = await fetch(base + '/admin/api/export/revenue.csv', { headers: { cookie } }); assert.match(await c.text(), /Ads/);
  assert.equal((await fetch(base + '/admin/api/export/revenue.csv')).status, 401);
});
test('admin can purge recorded data; default TTL is 1 hour', async () => {
  const cfg = require('../config'); assert.equal(cfg.uploadTtlHours, 1); assert.equal(cfg.eventRetentionDays, 0);
  sweepNow(); assert.ok(D.get('SELECT COUNT(*) c FROM events').c > 0, 'sweep keeps admin records');
  assert.equal((await j('/admin/api/uploads/clear-history', { method: 'POST', body: '{}' })).b.ok, true);
  const r = (await j('/admin/api/data/purge', { method: 'POST', body: JSON.stringify({ what: 'events', all: true }) })).b; assert.ok(r.removed > 0);
  assert.equal(D.get('SELECT COUNT(*) c FROM events').c, 0);
});

test('client timestamps are kept; beacon text/plain accepted; blank purge rejected; password change signs out other sessions', async () => {
  const before = D.get('SELECT COUNT(*) c FROM events').c, now = Date.now();
  const r = await fetch(base + '/api/track', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ vid: 'b1', events: [{ type: 'visit', ts: now - 5000 }] }) });
  assert.equal((await r.json()).stored, 1);
  const row = D.get("SELECT ts FROM events WHERE vid='b1'"); assert.ok(Math.abs(row.ts - (now - 5000)) < 1500, 'ts must be the client time, not 7 days ago');
  assert.equal((await j('/admin/api/data/purge', { method: 'POST', body: JSON.stringify({ what: 'events', olderThanDays: '' }) })).r.status, 400);
  assert.equal(D.get('SELECT COUNT(*) c FROM events').c, before + 1, 'blank value must not delete anything');
  const old = cookie; const ch = await j('/admin/api/password', { method: 'POST', body: JSON.stringify({ current: 'test-password-123', next: 'another-long-password' }) });
  assert.equal(ch.b.ok, true); cookie = ch.r.headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(base + '/admin/api/me', { headers: { cookie: old } })).status, 401, 'old session must be revoked');
  assert.equal((await j('/admin/api/me')).r.status, 200);
  const long = 'x'.repeat(20); assert.equal((await fetch(base + '/api/webhooks/razorpay', { method: 'POST', headers: { 'content-type': 'application/json', 'x-razorpay-signature': '\u00e9' + long }, body: '{}' })).status, 401);
});

test('sessions, per-event session ids and biodata backup flow into the admin panel', async () => {
  const vid = 'a1b2c3d4e5f60718293a4b5c', t = Date.now();
  const ev = [{ type: 'session_start', sid: 'sess-A', ts: t, path: '/', screen: '390x844', lang: 'en-IN' }, { type: 'click', sid: 'sess-A', ts: t + 1000, detail: 'Biodata Maker' }, { type: 'tool_run', sid: 'sess-A', ts: t + 2000, tool: 'x', ok: 1 },
    { type: 'session_end', sid: 'sess-A', ts: t + 9000, ms: 9000, active: 6000 }, { type: 'session_start', sid: 'sess-B', ts: t + 20000, path: '/' }];
  assert.equal((await j('/api/track', { method: 'POST', body: JSON.stringify({ vid, sid: 'sess-A', platform: 'web', events: ev }) })).b.stored, 5);
  const s = (await j('/admin/api/sessions?days=7')).b; const a = s.rows.find(r => r.sid === 'sess-A'), b = s.rows.find(r => r.sid === 'sess-B');
  assert.equal(a.events, 4); assert.equal(a.runs, 1); assert.equal(a.active_ms, 6000); assert.ok(a.ended); assert.ok(!b.ended);
  assert.equal((await j('/admin/api/sessions/sess-A')).b.events.length, 4);
  // biodata needs consent and a proper id
  assert.equal((await j('/api/biodata', { method: 'POST', body: JSON.stringify({ vid, data: { name: 'Asha' } }) })).r.status, 400);
  assert.equal((await j('/api/biodata', { method: 'POST', body: JSON.stringify({ vid, consent: true, tpl: 4, data: { name: 'Asha Verma', photo: 'x'.repeat(2000), sections: [] } }) })).r.status, 200);
  assert.equal((await j('/api/biodata/' + vid)).b.data.name, 'Asha Verma');
  const l = (await j('/admin/api/biodata')).b; assert.equal(l.rows[0].name, 'Asha Verma'); assert.equal(l.totals.n, 1);
  const d = (await j('/admin/api/biodata/' + vid)).b; assert.match(d.data.photo, /^\[photo/);
  assert.equal((await j('/admin/api/users')).b.rows.find(u => u.vid === vid).has_bio, 1);
  assert.equal((await j('/api/biodata/' + vid, { method: 'DELETE' })).b.removed, 1);
  assert.equal((await j('/api/biodata/' + vid)).b.found, false);
});

test('accounts: email sign-up/login, token on events, Google OAuth with one-time code, admin view', async () => {
  const mock = require('http').createServer((rq, rs) => { rs.setHeader('content-type', 'application/json'); rs.end(rq.url === '/token' ? JSON.stringify({ access_token: 'at' }) : JSON.stringify({ sub: 'g-123', email: 'priya@example.com', email_verified: true, name: 'Priya', picture: 'http://x/p.png' })); });
  await new Promise(r => mock.listen(39871, '127.0.0.1', r));
  try {
    const vid = 'ffeeddccbbaa009988776655', anon = cookie; cookie = '';
    assert.deepEqual((await j('/api/auth/providers')).b.oauth, ['google']);
    assert.equal((await j('/api/auth/signup', { method: 'POST', body: JSON.stringify({ email: 'bad', password: 'longenough' }) })).r.status, 400);
    assert.equal((await j('/api/auth/signup', { method: 'POST', body: JSON.stringify({ email: 'a@b.in', password: 'short' }) })).r.status, 400);
    await j('/api/track', { method: 'POST', body: JSON.stringify({ vid, sid: 'pre', events: [{ type: 'tool_run', tool: 'before-login', ok: 1, sid: 'pre' }] }) });
    const su = (await j('/api/auth/signup', { method: 'POST', body: JSON.stringify({ email: 'Ravi@Example.com', password: 'correct horse', name: 'Ravi', vid }) })).b;
    assert.ok(su.ok && su.token && su.user.email === 'ravi@example.com');
    assert.equal((await j('/api/auth/signup', { method: 'POST', body: JSON.stringify({ email: 'ravi@example.com', password: 'correct horse' }) })).r.status, 409);
    assert.equal(D.get("SELECT uid FROM events WHERE tool='before-login'").uid, su.user.id, 'earlier activity of this device joins the account');
    assert.equal((await j('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'ravi@example.com', password: 'wrong password' }) })).r.status, 401);
    const li = (await j('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'ravi@example.com', password: 'correct horse' }) })).b; assert.ok(li.token);
    assert.equal((await j('/api/auth/me', { headers: { authorization: 'Bearer ' + li.token } })).b.user.name, 'Ravi');
    assert.equal((await j('/api/auth/me', { headers: { authorization: 'Bearer nope' } })).r.status, 401);
    await j('/api/track', { method: 'POST', headers: { authorization: 'Bearer ' + li.token }, body: JSON.stringify({ vid, sid: 'post', events: [{ type: 'click', detail: 'Biodata Maker' }] }) });
    assert.equal(D.get("SELECT uid FROM events WHERE type='click' AND sid='post'").uid, su.user.id);
    // Google: start -> provider -> callback -> one-time code -> token
    const st = new URL((await fetch(base + '/api/auth/start/google?mode=app&vid=' + vid, { redirect: 'manual' })).headers.get('location')).searchParams.get('state');
    const cb = await fetch(base + '/api/auth/callback/google?code=abc&state=' + encodeURIComponent(st), { redirect: 'manual' });
    const loc = cb.headers.get('location'); assert.match(loc, /^sutrapix:\/\/auth\?code=/);
    const code = new URL(loc).searchParams.get('code'), ex = (await j('/api/auth/exchange', { method: 'POST', body: JSON.stringify({ code }) })).b;
    assert.ok(ex.ok && ex.user.email === 'priya@example.com' && ex.user.providers.includes('google'));
    assert.equal((await j('/api/auth/exchange', { method: 'POST', body: JSON.stringify({ code }) })).r.status, 400, 'codes work once');
    assert.equal((await fetch(base + '/api/auth/callback/google?code=abc&state=forged', { redirect: 'manual' })).status, 200, 'forged state shows an error page, signs nobody in');
    cookie = anon;
    const a = (await j('/admin/api/accounts')).b; assert.equal(a.totals.n, 2); assert.ok(a.rows.find(r => r.email === 'priya@example.com').providers.includes('google'));
    const det = (await j('/admin/api/accounts/' + su.user.id)).b; assert.ok(det.events.some(e => e.type === 'auth') && det.events.some(e => e.detail === 'Biodata Maker'));
    cookie = '';
    assert.equal((await j('/api/auth/delete', { method: 'POST', headers: { authorization: 'Bearer ' + li.token }, body: JSON.stringify({ password: 'correct horse' }) })).b.ok, true);
    assert.equal((await j('/api/auth/me', { headers: { authorization: 'Bearer ' + li.token } })).r.status, 401);
    cookie = anon;
  } finally { mock.close(); }
});
