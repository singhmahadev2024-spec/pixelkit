'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');
const cfg = require('./config');
fs.mkdirSync(path.join(cfg.dataDir, 'uploads'), { recursive: true });
const db = new DatabaseSync(path.join(cfg.dataDir, 'pixelkit.db'));
db.exec(`
PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS events(
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, day TEXT NOT NULL, vid TEXT, sid TEXT, platform TEXT, type TEXT NOT NULL,
  tool TEXT, section TEXT, ok INTEGER, ms INTEGER, files INTEGER, bytes INTEGER, msg TEXT, fp TEXT, path TEXT,
  browser TEXT, os TEXT, device TEXT, ver TEXT, country TEXT, ip_hash TEXT);
CREATE INDEX IF NOT EXISTS ev_ts ON events(ts); CREATE INDEX IF NOT EXISTS ev_day ON events(day, type); CREATE INDEX IF NOT EXISTS ev_tool ON events(tool, type); CREATE INDEX IF NOT EXISTS ev_fp ON events(fp);
CREATE TABLE IF NOT EXISTS uploads(
  id TEXT PRIMARY KEY, name TEXT, mime TEXT, size INTEGER, created INTEGER, expires INTEGER, platform TEXT, vid TEXT, ip_hash TEXT, tool TEXT,
  token_hash TEXT, downloads INTEGER DEFAULT 0, deleted INTEGER DEFAULT 0, deleted_at INTEGER, deleted_reason TEXT);
CREATE INDEX IF NOT EXISTS up_exp ON uploads(deleted, expires);
CREATE TABLE IF NOT EXISTS revenue(
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, day TEXT NOT NULL, source TEXT NOT NULL, amount REAL NOT NULL, currency TEXT NOT NULL,
  note TEXT, ref TEXT UNIQUE, created_by TEXT);
CREATE TABLE IF NOT EXISTS error_status(fp TEXT PRIMARY KEY, resolved INTEGER DEFAULT 0, note TEXT, ts INTEGER);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, actor TEXT, action TEXT, detail TEXT, ip_hash TEXT);
`);
const hasCol = (t, c) => db.prepare('PRAGMA table_info(' + t + ')').all().some(r => r.name === c);
if (!hasCol('events', 'detail')) db.exec('ALTER TABLE events ADD COLUMN detail TEXT');
db.exec(`
CREATE INDEX IF NOT EXISTS ev_sid ON events(sid, ts); CREATE INDEX IF NOT EXISTS ev_vid ON events(vid, ts);
CREATE TABLE IF NOT EXISTS sessions(
  sid TEXT PRIMARY KEY, vid TEXT, platform TEXT, ver TEXT, started INTEGER, last INTEGER, ended INTEGER, events INTEGER DEFAULT 0, runs INTEGER DEFAULT 0, errors INTEGER DEFAULT 0,
  active_ms INTEGER DEFAULT 0, total_ms INTEGER DEFAULT 0, entry TEXT, browser TEXT, os TEXT, device TEXT, country TEXT, screen TEXT, lang TEXT, referrer TEXT);
CREATE INDEX IF NOT EXISTS se_last ON sessions(last); CREATE INDEX IF NOT EXISTS se_vid ON sessions(vid);
CREATE TABLE IF NOT EXISTS biodata(
  vid TEXT PRIMARY KEY, name TEXT, tpl INTEGER, data TEXT NOT NULL, bytes INTEGER, created INTEGER, updated INTEGER, saves INTEGER DEFAULT 1, platform TEXT, ver TEXT, consent_ts INTEGER);
CREATE INDEX IF NOT EXISTS bio_upd ON biodata(updated);
`);
for (const [t, c] of [['events', 'uid'], ['sessions', 'uid'], ['biodata', 'uid']]) if (!hasCol(t, c)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} TEXT`);
db.exec(`
CREATE TABLE IF NOT EXISTS users(
  id TEXT PRIMARY KEY, email TEXT UNIQUE, name TEXT, pw_salt TEXT, pw_hash TEXT, avatar TEXT, created INTEGER, last_login INTEGER, logins INTEGER DEFAULT 0, disabled INTEGER DEFAULT 0, signup_via TEXT, platform TEXT, country TEXT);
CREATE TABLE IF NOT EXISTS identities(
  provider TEXT NOT NULL, puid TEXT NOT NULL, uid TEXT NOT NULL, email TEXT, created INTEGER, PRIMARY KEY(provider, puid));
CREATE INDEX IF NOT EXISTS id_uid ON identities(uid); CREATE INDEX IF NOT EXISTS ev_uid ON events(uid, ts); CREATE INDEX IF NOT EXISTS se_uid ON sessions(uid);
`);
const q = {};
const stmt = sql => q[sql] || (q[sql] = db.prepare(sql));
const all = (sql, ...a) => stmt(sql).all(...a), get = (sql, ...a) => stmt(sql).get(...a), run = (sql, ...a) => stmt(sql).run(...a);
const tx = fn => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
const getSetting = (k, d = null) => { const r = get('SELECT value FROM settings WHERE key=?', k); return r ? JSON.parse(r.value) : d; };
const setSetting = (k, v) => run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, JSON.stringify(v));
module.exports = { db, all, get, run, tx, getSetting, setSetting, crypto };
