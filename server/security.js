'use strict';
const crypto = require('crypto'), cfg = require('./config'), { getSetting, setSetting } = require('./db');
// secrets live in the database so they survive restarts without extra configuration
let secret = cfg.sessionSecret || getSetting('session_secret');
if (!secret) { secret = crypto.randomBytes(32).toString('hex'); setSetting('session_secret', secret); }
const b64 = b => Buffer.from(b).toString('base64url');
const hmac = (s, key = secret) => crypto.createHmac('sha256', key).update(s).digest('base64url');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const dayStr = (t = Date.now()) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10); // reporting day in IST
const ipHash = ip => hmac(String(ip) + '|' + dayStr(), secret).slice(0, 22); // rotates daily: cannot be linked across days
const hashPassword = (pw, salt = crypto.randomBytes(16).toString('hex')) => ({ salt, hash: crypto.scryptSync(pw, salt, 64).toString('hex') });
const verifyPassword = (pw, salt, hash) => { try { const a = Buffer.from(crypto.scryptSync(pw, salt, 64).toString('hex')), b = Buffer.from(hash); return a.length === b.length && crypto.timingSafeEqual(a, b); } catch { return false; } };
const sign = (payload, ttlMs) => { const p = b64(JSON.stringify({ ...payload, exp: Date.now() + ttlMs })); return p + '.' + hmac(p); };
const verify = tok => { if (!tok || !tok.includes('.')) return null; const [p, s] = tok.split('.'); const e = hmac(p), sb = Buffer.from(String(s)), eb = Buffer.from(e); if (sb.length !== eb.length || !crypto.timingSafeEqual(sb, eb)) return null; try { const o = JSON.parse(Buffer.from(p, 'base64url').toString()); return o.exp > Date.now() ? o : null; } catch { return null; } };
const parseCookies = h => Object.fromEntries((h || '').split(';').map(c => c.trim().split('=')).filter(a => a[0]).map(([k, ...v]) => [k, (() => { try { return decodeURIComponent(v.join('=')); } catch { return ''; } })()]));
/** small in-memory sliding-window limiter */
const limiter = (max, windowMs) => { const hits = new Map(); return key => { const now = Date.now(), a = (hits.get(key) || []).filter(t => now - t < windowMs); if (a.length >= max) { hits.set(key, a); return false; } a.push(now); hits.set(key, a); if (hits.size > 5000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > windowMs) hits.delete(k); return true; }; };
module.exports = { crypto, sha, hmac, dayStr, ipHash, hashPassword, verifyPassword, sign, verify, parseCookies, limiter, secret };
