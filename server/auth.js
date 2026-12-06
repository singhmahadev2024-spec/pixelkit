/* Accounts: email + password, and OAuth 2.0 sign-in (Google, GitHub, Microsoft) for every client (web, desktop, Android).
   Clients keep a signed bearer token. OAuth ends with a one-time code that the app exchanges for that token, so no token ever
   travels in a URL. Providers appear only when their client id and secret are set in the server environment. */
'use strict';
const express = require('express'), cfg = require('./config'), D = require('./db'), S = require('./security'), parseUa = require('./ua');
const router = express.Router();
const env = process.env, TOKEN_TTL = 30 * 864e5;
const PROVIDERS = {
  google: { id: env.GOOGLE_CLIENT_ID, secret: env.GOOGLE_CLIENT_SECRET, auth: env.OAUTH_GOOGLE_AUTH || 'https://accounts.google.com/o/oauth2/v2/auth', token: env.OAUTH_GOOGLE_TOKEN || 'https://oauth2.googleapis.com/token', info: env.OAUTH_GOOGLE_INFO || 'https://openidconnect.googleapis.com/v1/userinfo', scope: 'openid email profile',
    map: j => ({ puid: j.sub, email: j.email_verified ? j.email : null, name: j.name, avatar: j.picture }) },
  github: { id: env.GITHUB_CLIENT_ID, secret: env.GITHUB_CLIENT_SECRET, auth: env.OAUTH_GITHUB_AUTH || 'https://github.com/login/oauth/authorize', token: env.OAUTH_GITHUB_TOKEN || 'https://github.com/login/oauth/access_token', info: env.OAUTH_GITHUB_INFO || 'https://api.github.com/user', emails: env.OAUTH_GITHUB_EMAILS || 'https://api.github.com/user/emails', scope: 'read:user user:email',
    map: j => ({ puid: String(j.id), email: j._email || null, name: j.name || j.login, avatar: j.avatar_url }) },
  microsoft: { id: env.MICROSOFT_CLIENT_ID, secret: env.MICROSOFT_CLIENT_SECRET, auth: env.OAUTH_MICROSOFT_AUTH || 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize', token: env.OAUTH_MICROSOFT_TOKEN || 'https://login.microsoftonline.com/common/oauth2/v2.0/token', info: env.OAUTH_MICROSOFT_INFO || 'https://graph.microsoft.com/oidc/userinfo', scope: 'openid email profile',
    map: j => ({ puid: j.sub, email: j.email || null, name: j.name, avatar: null }) },
};
const enabled = () => Object.keys(PROVIDERS).filter(k => PROVIDERS[k].id && PROVIDERS[k].secret);
const str = (v, n) => (v == null ? '' : String(v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n));
const ipOf = req => req.ip || req.socket.remoteAddress || '';
const emailOk = e => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(e) && e.length <= 254;
const loginLimit = S.limiter(10, 15 * 60e3), signupLimit = S.limiter(10, 3600e3), apiLimit = S.limiter(120, 60e3);
const base = req => cfg.publicUrl || `${req.protocol}://${req.get('host')}`;

const publicUser = u => ({ id: u.id, email: u.email, name: u.name, avatar: u.avatar, created: u.created, providers: D.all('SELECT provider FROM identities WHERE uid=?', u.id).map(r => r.provider).concat(u.pw_hash ? ['email'] : []) });
const tokenFor = u => S.sign({ k: 'user', u: u.id }, TOKEN_TTL);
const bearer = req => { const h = req.get('authorization') || ''; return /^Bearer /i.test(h) ? h.slice(7) : (req.body && req.body.auth) || ''; };
/** the signed-in user for a request, or null */
const userFrom = (req, tokenOverride) => { const o = S.verify(tokenOverride || bearer(req)); if (!o || o.k !== 'user') return null; const u = D.get('SELECT * FROM users WHERE id=? AND disabled=0', o.u); return u || null; };

/** log an account event (sign up, sign in, sign out, delete) in the same table as everything else */
const logEvent = (req, uid, vid, detail, ok = 1) => {
  const now = Date.now(), ua = parseUa(req.get('user-agent'));
  D.run('INSERT INTO events(ts,day,vid,uid,platform,type,detail,ok,browser,os,device,ip_hash) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', now, S.dayStr(now), vid || null, uid || null, 'web', 'auth', detail, ok, ua.browser, ua.os, ua.device, S.ipHash(ipOf(req)));
};
/** everything this device did before signing in now belongs to the account */
const adopt = (uid, vid) => { if (!/^[a-f0-9]{24}$/.test(vid || '')) return; D.run('UPDATE events SET uid=? WHERE vid=? AND uid IS NULL', uid, vid); D.run('UPDATE sessions SET uid=? WHERE vid=? AND uid IS NULL', uid, vid); D.run('UPDATE biodata SET uid=? WHERE vid=? AND uid IS NULL', uid, vid); };
const created = (provider, req, email, name, avatar, pw) => {
  const id = 'u_' + S.crypto.randomBytes(9).toString('hex'), now = Date.now(), ua = parseUa(req.get('user-agent'));
  D.run('INSERT INTO users(id,email,name,pw_salt,pw_hash,avatar,created,last_login,logins,signup_via,platform,country) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id, email || null, name || (email ? email.split('@')[0] : 'User'), pw ? pw.salt : null, pw ? pw.hash : null, avatar || null, now, now, 1, provider, ua.device, str(req.get('cf-ipcountry') || req.get('x-vercel-ip-country'), 2) || null);
  return D.get('SELECT * FROM users WHERE id=?', id);
};
const touch = u => D.run('UPDATE users SET last_login=?, logins=logins+1 WHERE id=?', Date.now(), u.id);

router.use('/api/auth', (req, res, next) => { if (!apiLimit(ipOf(req))) return res.status(429).json({ ok: false, error: 'Too many requests. Wait a minute.' }); res.set('Cache-Control', 'no-store'); next(); });
router.get('/api/auth/providers', (req, res) => res.json({ email: true, oauth: enabled() }));
const json = express.json({ limit: '8kb', type: ['application/json', 'text/plain'] });

router.post('/api/auth/signup', json, (req, res) => {
  if (!signupLimit(ipOf(req))) return res.status(429).json({ ok: false, error: 'Too many sign-ups from this network. Try later.' });
  const b = req.body || {}, email = str(b.email, 254).toLowerCase(), pw = String(b.password || ''), name = str(b.name, 60);
  if (!emailOk(email)) return res.status(400).json({ ok: false, error: 'Enter a valid email address.' });
  if (pw.length < 8 || pw.length > 200) return res.status(400).json({ ok: false, error: 'Use a password of at least 8 characters.' });
  if (D.get('SELECT 1 x FROM users WHERE email=?', email)) return res.status(409).json({ ok: false, error: 'An account with this email already exists. Sign in instead.' });
  const u = created('email', req, email, name, null, S.hashPassword(pw)); adopt(u.id, b.vid); logEvent(req, u.id, b.vid, 'signup email');
  res.json({ ok: true, token: tokenFor(u), user: publicUser(u) });
});
router.post('/api/auth/login', json, (req, res) => {
  const b = req.body || {}, email = str(b.email, 254).toLowerCase();
  if (!loginLimit(ipOf(req) + '|' + email)) return res.status(429).json({ ok: false, error: 'Too many attempts. Wait 15 minutes.' });
  const u = D.get('SELECT * FROM users WHERE email=?', email), dummy = S.hashPassword('x');
  const ok = !!u && !u.disabled && u.pw_hash && S.verifyPassword(String(b.password || ''), u.pw_salt, u.pw_hash);
  if (!u || !u.pw_hash) S.verifyPassword('x', dummy.salt, dummy.hash);   // same cost whether or not the account exists
  if (!ok) { logEvent(req, u && u.id, b.vid, 'login failed', 0); return res.status(401).json({ ok: false, error: u && !u.pw_hash ? 'This account uses ' + (D.all('SELECT provider FROM identities WHERE uid=?', u.id)[0] || { provider: 'a social login' }).provider + '. Use that button to sign in.' : 'Wrong email or password.' }); }
  touch(u); adopt(u.id, b.vid); logEvent(req, u.id, b.vid, 'login email');
  res.json({ ok: true, token: tokenFor(u), user: publicUser(u) });
});
router.get('/api/auth/me', (req, res) => { const u = userFrom(req); if (!u) return res.status(401).json({ ok: false }); res.json({ ok: true, user: publicUser(u) }); });
router.post('/api/auth/logout', json, (req, res) => { const u = userFrom(req); if (u) logEvent(req, u.id, (req.body || {}).vid, 'logout'); res.json({ ok: true }); });
router.post('/api/auth/delete', json, (req, res) => {
  const u = userFrom(req); if (!u) return res.status(401).json({ ok: false });
  if (u.pw_hash && !S.verifyPassword(String((req.body || {}).password || ''), u.pw_salt, u.pw_hash)) return res.status(403).json({ ok: false, error: 'Wrong password.' });
  D.tx(() => { logEvent(req, null, (req.body || {}).vid, 'account deleted'); D.run('UPDATE events SET uid=NULL WHERE uid=?', u.id); D.run('UPDATE sessions SET uid=NULL WHERE uid=?', u.id); D.run('DELETE FROM biodata WHERE uid=?', u.id); D.run('DELETE FROM identities WHERE uid=?', u.id); D.run('DELETE FROM users WHERE id=?', u.id); });
  res.json({ ok: true });
});

/* ---------- OAuth 2.0 authorisation-code flow ---------- */
const codes = new Map();   // one-time code -> { uid, exp }
const newCode = uid => { const c = S.crypto.randomBytes(24).toString('base64url'); codes.set(c, { uid, exp: Date.now() + 90e3 }); for (const [k, v] of codes) if (v.exp < Date.now()) codes.delete(k); return c; };
router.post('/api/auth/exchange', json, (req, res) => {
  const c = String((req.body || {}).code || ''), r = codes.get(c); codes.delete(c);
  if (!r || r.exp < Date.now()) return res.status(400).json({ ok: false, error: 'This sign-in link expired. Try again.' });
  const u = D.get('SELECT * FROM users WHERE id=? AND disabled=0', r.uid); if (!u) return res.status(400).json({ ok: false });
  adopt(u.id, (req.body || {}).vid); res.json({ ok: true, token: tokenFor(u), user: publicUser(u) });
});
router.get('/api/auth/start/:provider', (req, res) => {
  const p = PROVIDERS[req.params.provider];
  if (!p || !p.id || !p.secret) return res.status(404).type('text').send('This sign-in option is not set up.');
  const mode = req.query.mode === 'app' ? 'app' : 'popup', vid = /^[a-f0-9]{24}$/.test(req.query.vid || '') ? req.query.vid : '';
  const state = S.sign({ k: 'oauth', p: req.params.provider, mode, vid, n: S.crypto.randomBytes(6).toString('hex') }, 10 * 60e3);
  const q = new URLSearchParams({ client_id: p.id, redirect_uri: `${base(req)}/api/auth/callback/${req.params.provider}`, response_type: 'code', scope: p.scope, state });
  if (req.params.provider === 'google') q.set('prompt', 'select_account');
  res.redirect(p.auth + '?' + q);
});
const done = (res, mode, code, err) => {
  if (mode === 'app') return res.redirect('sutrapix://auth?' + (code ? 'code=' + encodeURIComponent(code) : 'error=' + encodeURIComponent(err)));
  const payload = JSON.stringify({ pkAuth: code || null, error: err || null }).replace(/</g, '\\u003c');
  res.set({ 'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'", 'Referrer-Policy': 'no-referrer' }).type('html').send(`<!doctype html><meta charset="utf-8"><title>Sutrapix sign-in</title><body style="font:16px system-ui;padding:2rem"><p>${err ? 'Sign-in failed. You can close this window.' : 'Signed in. You can close this window.'}</p><p id="c" hidden>If Sutrapix did not sign you in by itself, copy this code into the sign-in window: <b style="user-select:all">${code ? String(code).replace(/[^\w-]/g, '') : ''}</b></p><script>var P=${payload};try{if(window.opener){window.opener.postMessage(P,${JSON.stringify(process.env.OAUTH_ORIGIN || '*')});setTimeout(function(){window.close()},400)}else if(P.pkAuth){document.getElementById('c').hidden=false}}catch(e){}</script>`);
};
router.get('/api/auth/callback/:provider', async (req, res) => {
  const p = PROVIDERS[req.params.provider], st = S.verify(String(req.query.state || ''));
  const mode = st && st.mode === 'app' ? 'app' : 'popup';
  if (!p || !p.id || !st || st.k !== 'oauth' || st.p !== req.params.provider) return done(res, mode, null, 'bad_state');
  if (req.query.error || !req.query.code) return done(res, mode, null, str(req.query.error, 40) || 'cancelled');
  try {
    const tr = await fetch(p.token, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: p.id, client_secret: p.secret, code: String(req.query.code), grant_type: 'authorization_code', redirect_uri: `${base(req)}/api/auth/callback/${req.params.provider}` }) });
    const tj = await tr.json(); if (!tj.access_token) throw new Error('no token');
    const H = { Authorization: 'Bearer ' + tj.access_token, Accept: 'application/json', 'User-Agent': 'Sutrapix' };
    const info = await (await fetch(p.info, { headers: H })).json();
    if (p.emails) { try { const em = await (await fetch(p.emails, { headers: H })).json(); const best = (Array.isArray(em) ? em : []).find(e => e.primary && e.verified) || (Array.isArray(em) ? em : []).find(e => e.verified); info._email = best && best.email; } catch { /* email stays unknown */ } }
    const m = p.map(info); if (!m.puid) throw new Error('no id');
    const email = m.email && emailOk(String(m.email).toLowerCase()) ? String(m.email).toLowerCase() : null;
    let ident = D.get('SELECT * FROM identities WHERE provider=? AND puid=?', req.params.provider, m.puid), u = ident && D.get('SELECT * FROM users WHERE id=?', ident.uid), how = 'login';
    if (!u && email) { u = D.get('SELECT * FROM users WHERE email=?', email); if (u) how = 'linked'; }   // same verified email: same person
    if (!u) { u = created(req.params.provider, req, email, str(m.name, 60), m.avatar); how = 'signup'; }
    if (u.disabled) return done(res, mode, null, 'disabled');
    if (!ident) D.run('INSERT OR IGNORE INTO identities(provider,puid,uid,email,created) VALUES(?,?,?,?,?)', req.params.provider, m.puid, u.id, email, Date.now());
    if (how !== 'signup') touch(u);
    adopt(u.id, st.vid); logEvent(req, u.id, st.vid, `${how} ${req.params.provider}`);
    done(res, mode, newCode(u.id));
  } catch (e) { console.error('oauth', req.params.provider, e.message); done(res, mode, null, 'failed'); }
});
module.exports = { router, userFrom, enabled };
