'use strict';
const $ = s => document.querySelector(s);
const NS = 'http://www.w3.org/2000/svg';
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const k in attrs || {}) { const v = attrs[k]; if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'value') e.value = v; else e.setAttribute(k, v); }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
const num = n => (+n || 0).toLocaleString('en-IN');
let CUR = 'INR';
const money = n => { try { return new Intl.NumberFormat('en-IN', { style: 'currency', currency: CUR, maximumFractionDigits: 2 }).format(+n || 0); } catch { return CUR + ' ' + (+n || 0); } };
const bytes = n => n > 1e9 ? (n / 1e9).toFixed(2) + ' GB' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : n > 1e3 ? (n / 1e3).toFixed(0) + ' KB' : (n || 0) + ' B';
const when = t => t ? new Date(t).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '-';
const ago = t => { const s = (Date.now() - t) / 1000; return s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + ' min ago' : s < 86400 ? Math.floor(s / 3600) + ' h ago' : Math.floor(s / 86400) + ' d ago'; };
const left = t => { const s = (t - Date.now()) / 1000; if (s <= 0) return 'expired'; return Math.floor(s / 3600) + 'h ' + Math.floor(s % 3600 / 60) + 'm left'; };
async function api(path, opt = {}) {
  const r = await fetch('/admin/api' + path, { credentials: 'same-origin', ...opt, headers: { 'Content-Type': 'application/json', ...(opt.headers || {}) }, body: opt.body ? JSON.stringify(opt.body) : undefined });
  if (r.status === 401 && path !== '/login') { showLogin(); throw new Error('auth'); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Request failed'); return j;
}
const stat = (l, v, s, c) => h('div', { class: 'card stat ' + (c || '') }, h('div', { class: 'l' }, l), h('div', { class: 'v' }, v), s ? h('div', { class: 's' }, s) : null);
const table = (cols, rows, empty = 'Nothing yet.') => rows.length ? h('div', { class: 'wrap' }, h('table', {}, h('thead', {}, h('tr', {}, cols.map(c => h('th', { class: c.n ? 'n' : '' }, c.t)))), h('tbody', {}, rows.map(r => h('tr', {}, cols.map(c => h('td', { class: (c.n ? 'n ' : '') + (c.c || '') }, c.f(r)))))))) : h('div', { class: 'empty' }, empty);
const barCell = (v, max, o) => h('div', { class: 'bar' + (o ? ' o' : '') }, (() => { const i = document.createElement('i'); i.style.width = Math.max(2, max ? v / max * 100 : 0) + '%'; return i; })());
function breakdown(title, rows, key = 'name', val = 'visitors') { const max = Math.max(1, ...rows.map(r => r[val])); return h('div', { class: 'card' }, h('h3', {}, title), rows.length ? table([{ t: '', f: r => r[key] || 'unknown' }, { t: '', f: r => barCell(r[val], max) }, { t: '', n: 1, f: r => num(r[val]) }], rows) : h('div', { class: 'empty' }, 'No data yet.')); }

function chart(series, lines) {
  const W = 640, H = 190, P = { l: 34, r: 8, t: 8, b: 22 }, n = series.length, svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const max = Math.max(1, ...lines.flatMap(l => series.map(s => s[l.k] || 0))), x = i => P.l + (n < 2 ? 0 : i * (W - P.l - P.r) / (n - 1)), y = v => P.t + (H - P.t - P.b) * (1 - v / max);
  const mk = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
  for (let g = 0; g <= 4; g++) { const v = max * g / 4; svg.append(mk('line', { x1: P.l, x2: W - P.r, y1: y(v), y2: y(v), stroke: 'currentColor', 'stroke-opacity': .12 })); const t = mk('text', { x: 2, y: y(v) + 4, 'font-size': 10, fill: 'currentColor', 'fill-opacity': .6 }); t.textContent = v >= 1000 ? Math.round(v / 1000) + 'k' : Math.round(v); svg.append(t); }
  [0, Math.floor((n - 1) / 2), n - 1].forEach(i => { if (series[i]) { const t = mk('text', { x: x(i), y: H - 6, 'font-size': 10, 'text-anchor': i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle', fill: 'currentColor', 'fill-opacity': .6 }); t.textContent = series[i].day.slice(5); svg.append(t); } });
  for (const l of lines) { svg.append(mk('polyline', { fill: 'none', stroke: l.c, 'stroke-width': 2, 'stroke-linejoin': 'round', points: series.map((s, i) => x(i) + ',' + y(s[l.k] || 0)).join(' ') })); }
  const tip = series.map((s, i) => { const r = mk('rect', { x: x(i) - 4, y: 0, width: 8, height: H, fill: 'transparent' }); const t = mk('title', {}); t.textContent = s.day + '\n' + lines.map(l => l.t + ': ' + num(s[l.k])).join('\n'); r.append(t); return r; }); svg.append(...tip);
  return h('div', { class: 'chart' }, svg, h('div', { class: 'legend' }, lines.map(l => h('span', {}, (() => { const i = document.createElement('i'); i.style.background = l.c; return i; })(), l.t))));
}
const G = 'rgb(19,136,8)', O = 'rgb(255,153,51)', R = 'rgb(192,57,43)';

const days = () => $('#days').value;
const VIEWS = {
  async overview() {
    const o = await api('/overview?days=' + days()), c = o.cards; CUR = o.currency;
    return h('div', {},
      h('div', { class: 'grid' }, stat('Active now', num(c.activeNow), 'last 5 minutes', 'g'), stat('Visitors today', num(c.visitorsToday), num(c.visitors7) + ' in 7 days', 'g'), stat('Visitors (30 d)', num(c.visitors30), num(c.visitorsAll) + ' all time', 'g'),
        stat('Tool runs today', num(c.runsToday), num(c.runsPeriod) + ' in period', 'o'), stat('Failed runs', num(c.failsPeriod), 'in period', c.failsPeriod ? 'r' : ''), stat('Open errors', num(c.openErrors), num(c.errorsPeriod) + ' reports', c.openErrors ? 'r' : ''),
        stat('Files on server', num(c.uploadsActive), bytes(c.uploadsBytes) + ' · files auto-deleted', 'o'), stat('Revenue this month', money(c.revenueMonth), money(c.revenueToday) + ' today', 'o'), stat('Revenue total', money(c.revenueTotal), money(c.revenuePeriod) + ' in period', 'o')),
      h('div', { class: 'card' }, h('h3', {}, 'Traffic and tool use'), chart(o.series, [{ k: 'visitors', t: 'Visitors', c: G }, { k: 'runs', t: 'Tool runs', c: O }, { k: 'errors', t: 'Errors', c: R }])),
      h('div', { class: 'two' }, h('div', { class: 'card' }, h('h3', {}, 'Revenue per day'), chart(o.series, [{ k: 'revenue', t: 'Revenue', c: O }])),
        h('div', { class: 'card' }, h('h3', {}, 'Top tools'), table([{ t: 'Tool', f: r => r.tool }, { t: 'Runs', n: 1, f: r => num(r.runs) }, { t: 'Failed', n: 1, f: r => num(r.fails) }], o.topTools, 'No tool runs yet.'))),
      breakdown('Platforms (web / desktop / android / pwa)', o.platforms));
  },
  async tools() {
    const t = await api('/tools?days=' + days()), max = Math.max(1, ...t.rows.map(r => r.runs));
    return h('div', {}, h('div', { class: 'two' }, breakdown('Runs by section', t.bySection.map(r => ({ name: r.section || 'other', visitors: r.runs }))), breakdown('Runs by platform', t.byPlatform.map(r => ({ name: r.platform, visitors: r.runs })))),
      h('div', { class: 'card' }, h('h3', {}, 'Every tool'), table([{ t: 'Tool', f: r => r.tool }, { t: 'Section', f: r => r.section || '' }, { t: 'Usage', f: r => barCell(r.runs, max) }, { t: 'Runs', n: 1, f: r => num(r.runs) }, { t: 'Opens', n: 1, f: r => num(r.opens) }, { t: 'Users', n: 1, f: r => num(r.users) },
        { t: 'Fail %', n: 1, f: r => r.runs ? Math.round(r.fails / r.runs * 100) + '%' : '0%' }, { t: 'Avg time', n: 1, f: r => r.avg_ms != null ? (r.avg_ms / 1000).toFixed(1) + ' s' : '-' }, { t: 'Data', n: 1, f: r => bytes(r.bytes) }, { t: 'Last used', f: r => ago(r.last_ts) }], t.rows, 'No tool runs in this period.')));
  },
  async errors() {
    const st = VIEWS._est || 'open', e = await api('/errors?days=' + days() + '&status=' + st);
    const box = h('div', {}, h('div', { class: 'row' }, ['open', 'resolved', 'all'].map(s => h('button', { class: 'btn sm' + (s === st ? ' primary' : ''), onclick: () => { VIEWS._est = s; load(); } }, s))),
      h('div', { class: 'card' }, h('h3', {}, 'Errors, grouped by cause'), chart(e.trend.sort((a, b) => a.day < b.day ? -1 : 1), [{ k: 'errors', t: 'Errors per day', c: R }]), h('p', { class: 'note' }, 'Messages are scrubbed of emails, links and file names before they are stored.')),
      h('div', { class: 'card' }, table([{ t: 'Error', c: 'msg', f: r => r.msg }, { t: 'Tool / detail', f: r => [r.tool, r.detail].filter(Boolean).join(' · ') }, { t: 'Count', n: 1, f: r => num(r.count) }, { t: 'Users', n: 1, f: r => num(r.users) }, { t: 'Where', f: r => (r.platforms || '') + (r.browsers ? ' · ' + r.browsers : '') }, { t: 'Version', f: r => r.ver || '' }, { t: 'Last seen', f: r => ago(r.last_ts) },
        { t: '', f: r => h('button', { class: 'btn sm', onclick: async () => { await api('/errors/resolve', { method: 'POST', body: { fp: r.fp, resolved: !r.resolved } }); load(); } }, r.resolved ? 'Reopen' : 'Resolve') }], e.rows, 'No errors. ')));
    return box;
  },
  async uploads() {
    const u = await api('/uploads?state=' + (VIEWS._ust || 'active')), t = u.totals;
    return h('div', {}, h('div', { class: 'grid' }, stat('On server now', num(t.active), bytes(t.bytes_active), 'o'), stat('All time uploads', num(t.total), bytes(t.bytes_total)), stat('Auto-deleted files', num(t.expired), '', 'g'), stat('Deleted by users', num(t.by_user), ''), stat('Deleted by admin', num(t.by_admin)), stat('Downloads', num(t.downloads))),
      (() => { const f = h('input', { type: 'file' }), out = h('div', { class: 'note' }); return h('div', { class: 'card' }, h('h3', {}, 'Upload a file and get a link'), h('p', { class: 'note' }, `Only you can do this. The link stops working and the file is deleted ${u.ttlHours} hour(s) after upload.`),
        h('div', { class: 'row' }, f, h('button', { class: 'btn primary', onclick: async () => { if (!f.files[0]) return; const fd = new FormData(); fd.append('file', f.files[0], f.files[0].name); fd.append('tool', 'admin'); out.textContent = 'Uploading…';
          try { const r = await fetch('/admin/api/upload', { method: 'POST', body: fd, credentials: 'same-origin' }), d = await r.json(); if (!r.ok) throw new Error(d.error || 'Upload failed'); out.replaceChildren('Link: ', h('code', {}, d.url), ' ', h('button', { class: 'btn sm', onclick: () => navigator.clipboard.writeText(d.url) }, 'Copy')); } catch (e) { out.textContent = e.message; } } }, 'Upload')), out); })(),
      h('div', { class: 'row' }, h('button', { class: 'btn sm' + (VIEWS._ust !== 'all' ? ' primary' : ''), onclick: () => { VIEWS._ust = 'active'; load(); } }, 'Active'), h('button', { class: 'btn sm' + (VIEWS._ust === 'all' ? ' primary' : ''), onclick: () => { VIEWS._ust = 'all'; load(); } }, 'History'),
        h('button', { class: 'btn sm danger', onclick: async () => { if (confirm('Delete ALL files on the server now?')) { await api('/uploads/purge', { method: 'POST', body: {} }); load(); } } }, 'Delete all files now'), h('button', { class: 'btn sm danger', onclick: async () => { if (confirm('Remove all deleted-file records from this history? This cannot be undone.')) { await api('/uploads/clear-history', { method: 'POST', body: {} }); load(); } } }, 'Clear history'), h('a', { class: 'btn sm', href: '/admin/api/export/uploads.csv' }, 'Export CSV')),
      h('div', { class: 'card' }, h('p', { class: 'note' }, `The file itself is removed ${u.ttlHours} hour(s) after upload (uploads are made only from this panel). This record stays here until you delete it. Max ${u.maxMb} MB each.`),
        table([{ t: 'File', f: r => r.name }, { t: 'Size', n: 1, f: r => bytes(r.size) }, { t: 'Tool', f: r => r.tool || '' }, { t: 'From', f: r => r.platform || '' }, { t: 'Uploaded', f: r => ago(r.created) }, { t: 'Status', f: r => r.deleted ? h('span', { class: 'tag' }, 'deleted: ' + r.deleted_reason) : h('span', { class: 'tag wait' }, left(r.expires)) }, { t: 'Downloads', n: 1, f: r => r.downloads },
          { t: '', f: r => r.deleted ? '' : h('button', { class: 'btn sm danger', onclick: async () => { await api('/uploads/' + r.id, { method: 'DELETE' }); load(); } }, 'Delete') }], u.rows, 'No uploads.')));
  },
  async visitors() {
    const v = await api('/visitors?days=' + days());
    return h('div', {}, h('div', { class: 'grid' }, stat('Unique visitors', num(v.total), 'in period', 'g'), stat('New', num(v.newVisitors), 'first seen in period', 'g'), stat('Returning', num(v.returning), '', 'o')),
      h('div', { class: 'two' }, breakdown('Platform', v.platforms), breakdown('Browser', v.browsers), breakdown('Operating system', v.os), breakdown('Device', v.devices), breakdown('Country', v.countries), breakdown('App version', v.versions), breakdown('Pages', v.pages.map(p => ({ name: p.name, visitors: p.visits })), 'name', 'visitors')),
      h('div', { class: 'card' }, h('h3', {}, 'Daily visitors'), table([{ t: 'Day', f: r => r.day }, { t: 'Visitors', n: 1, f: r => num(r.visitors) }, { t: 'Visits', n: 1, f: r => num(r.visits) }], v.daily)),
      h('p', { class: 'note' }, 'Visitors are counted by a random id stored on their device. IP addresses are never stored — only a one-way hash that changes every day.'));
  },
  async activity() {
    const t = VIEWS._at || '', e = await api('/events?limit=100' + (t ? '&type=' + t : ''));
    return h('div', {}, h('div', { class: 'row' }, ['', 'auth', 'session_start', 'session_end', 'view', 'click', 'change', 'save', 'biodata', 'visit', 'tool_open', 'tool_run', 'error', 'download', 'install'].map(s => h('button', { class: 'btn sm' + (s === t ? ' primary' : ''), onclick: () => { VIEWS._at = s; load(); } }, s || 'all')), h('a', { class: 'btn sm', href: '/admin/api/export/events.csv' }, 'Export CSV')),
      h('div', { class: 'card' }, table([{ t: 'When', f: r => ago(r.ts) }, { t: 'Event', f: r => h('span', { class: 'tag' + (r.type === 'error' ? ' bad' : '') }, r.type) }, { t: 'Tool', f: r => r.tool || '' }, { t: 'Platform', f: r => r.platform || '' }, { t: 'Result', f: r => r.ok == null ? '' : r.ok ? 'ok' : 'failed' }, { t: 'Time', n: 1, f: r => r.ms != null ? r.ms + ' ms' : '' }, { t: 'Detail', c: 'msg', f: r => r.msg || '' }, { t: 'Device', f: r => [r.browser, r.os].filter(Boolean).join(' / ') }], e.rows, 'No events yet.')));
  },
  async accounts() {
    if (VIEWS._av) { const id = VIEWS._av; VIEWS._av = null; return accountDetail(id); }
    const d = await api('/accounts'), t = d.totals, max = Math.max(1, ...d.by.map(x => x.n));
    return h('div', {}, h('div', { class: 'grid' }, stat('Accounts', num(t.n), num(t.today) + ' new today', 'g'), stat('Signed in (7 days)', num(t.active7), '', 'g'), stat('Disabled', num(t.disabled), '', t.disabled ? 'r' : '')),
      breakdown('How people signed up', d.by.map(x => ({ name: x.name || 'unknown', visitors: x.n }))),
      h('div', { class: 'card' }, h('div', { class: 'row' }, h('h3', {}, 'All accounts'), h('a', { class: 'btn sm', href: '/admin/api/export/accounts.csv' }, 'Export CSV')), table([{ t: 'Account', f: r => h('a', { href: '#accounts', onclick: e => { e.preventDefault(); VIEWS._av = r.id; load(); } }, r.email || r.name || r.id) }, { t: 'Name', f: r => r.name || '' }, { t: 'Sign-in options', f: r => [r.has_pw ? 'email' : '', r.providers || ''].filter(Boolean).join(', ') },
        { t: 'Joined', f: r => when(r.created) }, { t: 'Last sign-in', f: r => ago(r.last_login) }, { t: 'Sign-ins', n: 1, f: r => num(r.logins) }, { t: 'Sessions', n: 1, f: r => num(r.sessions) }, { t: 'Actions', n: 1, f: r => num(r.events) }, { t: 'Biodata', f: r => r.has_bio ? 'saved' : '' }, { t: 'Status', f: r => r.disabled ? h('span', { class: 'tag bad' }, 'disabled') : h('span', { class: 'tag' }, 'active') }], d.rows, 'No accounts yet.')));
  },
  async sessions() {
    const d = await api('/sessions?days=' + days()), t = d.totals, dur = ms => !ms ? '-' : ms < 60e3 ? Math.round(ms / 1000) + ' s' : Math.floor(ms / 60e3) + ' min ' + Math.round(ms % 60e3 / 1000) + ' s';
    const state = r => r.ended ? h('span', { class: 'tag' }, 'left') : (d.now - r.last < 5 * 60e3 ? h('span', { class: 'tag ok' }, 'live') : h('span', { class: 'tag' }, 'dropped'));
    return h('div', {}, h('div', { class: 'grid' }, stat('Sessions', num(t.n), 'a session ends when the person leaves', 'g'), stat('Different users', num(t.users), '', 'g'), stat('Average time active', dur(t.avg_active), 'average stay ' + dur(t.avg_total), 'o'), stat('Actions per session', (t.avg_events || 0).toFixed(1), num(t.abandoned) + ' closed without a goodbye', 'o')),
      h('div', { class: 'card' }, h('div', { class: 'row' }, h('h3', {}, 'Every visit'), h('a', { class: 'btn sm', href: '/admin/api/export/sessions.csv' }, 'Export CSV')), table([{ t: 'Started', f: r => when(r.started) }, { t: 'User', f: r => r.email ? r.email : h('a', { href: '#users', onclick: () => { VIEWS._uv = r.vid; page = 'users'; location.hash = 'users'; load(); } }, (r.vid || '').slice(0, 8) + ' (guest)') }, { t: 'Status', f: state },
        { t: 'Active', n: 1, f: r => dur(r.active_ms) }, { t: 'Stay', n: 1, f: r => dur(r.total_ms || (r.last - r.started)) }, { t: 'Actions', n: 1, f: r => num(r.events) }, { t: 'Runs', n: 1, f: r => num(r.runs) }, { t: 'Errors', n: 1, f: r => num(r.errors) },
        { t: 'Where', f: r => [r.platform, r.os, r.browser, r.country].filter(Boolean).join(' · ') }, { t: 'Came from', f: r => r.referrer || 'direct' },
        { t: '', f: r => h('button', { class: 'btn sm', onclick: () => timeline(r.sid) }, 'Timeline') }], d.rows, 'No sessions yet.')));
  },
  async users() {
    if (VIEWS._uv) { const vid = VIEWS._uv; VIEWS._uv = null; return userDetail(vid); }
    const d = await api('/users?days=' + days());
    return h('div', { class: 'card' }, h('h3', {}, 'Every user (random id on their device, no names unless they saved a biodata)'), table([{ t: 'User', f: r => h('a', { href: '#users', onclick: e => { e.preventDefault(); VIEWS._uv = r.vid; load(); } }, r.vid.slice(0, 8)) }, { t: 'Biodata', f: r => r.has_bio ? (r.bio_name || 'saved') : '' }, { t: 'First seen', f: r => when(r.first_seen) }, { t: 'Last seen', f: r => ago(r.last_seen) },
      { t: 'Sessions', n: 1, f: r => num(r.sessions) }, { t: 'Actions', n: 1, f: r => num(r.events) }, { t: 'Runs', n: 1, f: r => num(r.runs) }, { t: 'Errors', n: 1, f: r => num(r.errors) }, { t: 'Time active', n: 1, f: r => Math.round(r.active_ms / 60e3) + ' min' }, { t: 'Where', f: r => [r.platform, r.os, r.country].filter(Boolean).join(' · ') }], d.rows, 'No users yet.'));
  },
  async biodata() {
    const d = await api('/biodata'), t = d.totals;
    return h('div', {}, h('div', { class: 'grid' }, stat('Biodata saved', num(t.n), 'only from people who agreed in the app', 'g'), stat('Auto-saves', num(t.saves), '', 'o'), stat('Stored', bytes(t.bytes), '', 'o')),
      h('div', { class: 'card' }, h('div', { class: 'row' }, h('h3', {}, 'Saved biodata'), h('a', { class: 'btn sm', href: '/admin/api/export/biodata.csv' }, 'Export list')), h('p', { class: 'note' }, 'These are personal details. Open them only when needed; each view and download is written to the audit log.'),
        table([{ t: 'Name', f: r => r.name || '(no name)' }, { t: 'Template', n: 1, f: r => r.tpl != null ? '#' + (r.tpl + 1) : '' }, { t: 'Last saved', f: r => when(r.updated) }, { t: 'Saves', n: 1, f: r => num(r.saves) }, { t: 'Size', n: 1, f: r => bytes(r.bytes) }, { t: 'From', f: r => r.platform || '' },
          { t: '', f: r => h('span', { class: 'row' }, h('button', { class: 'btn sm', onclick: () => bioDetail(r.vid) }, 'View'), h('a', { class: 'btn sm', href: '/admin/api/biodata/' + r.vid + '/download' }, 'Download'), h('button', { class: 'btn sm danger', onclick: async () => { if (confirm('Delete this saved biodata?')) { await api('/biodata/' + r.vid, { method: 'DELETE' }); load(); } } }, 'Delete')) }], d.rows, 'Nothing saved yet.')));
  },
  async revenue() {
    const r = await api('/revenue'); CUR = r.currency; const src = h('input', { placeholder: 'Source (AdSense, Pro plan…)', maxlength: 40 }), amt = h('input', { type: 'number', step: '0.01', placeholder: 'Amount' }), day = h('input', { type: 'date' }), note = h('input', { placeholder: 'Note (optional)' }), err = h('div', { class: 'err' });
    return h('div', {}, h('div', { class: 'two' }, h('div', { class: 'card' }, h('h3', {}, 'Add earnings'), h('div', { class: 'row' }, src, amt, day, note, h('button', { class: 'btn primary', onclick: async () => { try { await api('/revenue', { method: 'POST', body: { source: src.value, amount: amt.value, day: day.value || undefined, note: note.value } }); load(); } catch (e) { err.textContent = e.message; } } }, 'Add')), err,
      h('p', { class: 'note' }, 'Ad networks and manual payouts are entered here. Use a negative amount for refunds or costs.')),
      h('div', { class: 'card' }, h('h3', {}, 'Automatic: Razorpay'), h('p', {}, r.webhook.razorpay ? 'Enabled. Add this webhook URL in your Razorpay dashboard (event: payment.captured):' : 'Not enabled. Set RAZORPAY_WEBHOOK_SECRET on the server, then add this webhook URL (event: payment.captured):'), h('code', {}, r.webhook.url))),
      h('div', { class: 'two' }, h('div', { class: 'card' }, h('h3', {}, 'By source'), table([{ t: 'Source', f: x => x.source }, { t: 'Payments', n: 1, f: x => num(x.n) }, { t: 'Total', n: 1, f: x => money(x.total) }], r.bySource)), h('div', { class: 'card' }, h('h3', {}, 'By month'), table([{ t: 'Month', f: x => x.month }, { t: 'Payments', n: 1, f: x => num(x.n) }, { t: 'Total', n: 1, f: x => money(x.total) }], r.byMonth))),
      h('div', { class: 'card' }, h('div', { class: 'row' }, h('h3', {}, 'Ledger'), h('a', { class: 'btn sm', href: '/admin/api/export/revenue.csv' }, 'Export CSV')), table([{ t: 'Date', f: x => x.day }, { t: 'Source', f: x => x.source }, { t: 'Amount', n: 1, f: x => money(x.amount) }, { t: 'Note', f: x => x.note || '' }, { t: 'Entry', f: x => x.ref ? 'auto' : 'manual' }, { t: '', f: x => h('button', { class: 'btn sm danger', onclick: async () => { if (confirm('Delete this entry?')) { await api('/revenue/' + x.id, { method: 'DELETE' }); load(); } } }, 'Delete') }], r.rows, 'No earnings recorded yet.')));
  },
  async settings() {
    const s = await api('/settings'), cur = h('input', { type: 'password', autocomplete: 'current-password', placeholder: 'Current password' }), nw = h('input', { type: 'password', autocomplete: 'new-password', placeholder: 'New password (10+ characters)' }), pm = h('div', { class: 'err' }), cc = h('input', { value: s.currency, maxlength: 3, size: 4 });
    const sw = (label, key, desc) => h('div', { class: 'sw' }, h('span', {}, h('b', {}, label), h('div', { class: 'note' }, desc)), h('button', { class: 'btn sm' + (s[key] ? ' primary' : ''), onclick: async () => { await api('/settings', { method: 'POST', body: { [key]: !s[key] } }); load(); } }, s[key] ? 'On' : 'Off'));
    return h('div', { class: 'two' }, h('div', { class: 'card' }, h('h3', {}, 'Website controls'), sw('Visitor tracking', 'trackingEnabled', 'Off = nothing is recorded, apps keep working.'), sw('Shared links (24-hour uploads)', 'uploadsEnabled', 'Off = users cannot upload anything to the server.'),
      h('div', { class: 'sw' }, h('span', {}, h('b', {}, 'Currency'), h('div', { class: 'note' }, 'Three-letter code, for example INR or USD.')), cc, h('button', { class: 'btn sm', onclick: async () => { await api('/settings', { method: 'POST', body: { currency: cc.value.toUpperCase() } }); load(); } }, 'Save')),
      h('div', { class: 'sw' }, h('span', {}, h('b', {}, 'Privacy notice version ' + s.noticeVersion), h('div', { class: 'note' }, 'Raise it to ask every user to read and accept the notice again.')), h('button', { class: 'btn sm', onclick: async () => { await api('/settings', { method: 'POST', body: { bumpNotice: true } }); load(); } }, 'Ask again')),
      h('p', { class: 'note' }, `Fixed by server config: shared files deleted after ${s.fixed.uploadTtlHours} h, max ${s.fixed.uploadMaxMb} MB. ` + (s.fixed.autoPurge ? `Records auto-deleted after ${s.fixed.eventRetentionDays} days.` : 'Records are kept until you delete them.'))),
      h('div', { class: 'card' }, h('h3', {}, 'Delete recorded data'), h('p', { class: 'note' }, 'All visitor, tool, error and activity records stay here until you delete them.'), (() => { const dd = h('input', { type: 'number', min: 0, value: 30, size: 4 }); return h('div', { class: 'row' }, 'Older than', dd, 'days', h('button', { class: 'btn danger', onclick: async () => { if (confirm('Delete activity records older than ' + dd.value + ' days? This cannot be undone.')) { const r = await api('/data/purge', { method: 'POST', body: { what: 'events', olderThanDays: dd.value } }).catch(e => ({ removed: 0, error: e.message })); if (r.error) return alert(r.error); alert('Removed ' + r.removed + ' records.'); } } }, 'Delete'), h('button', { class: 'btn danger', onclick: async () => { if (confirm('Delete ALL activity records (visitors, tools, errors)? This cannot be undone.') && confirm('Really delete everything?')) { const r = await api('/data/purge', { method: 'POST', body: { what: 'events', all: true } }); alert('Removed ' + r.removed + ' records.'); } } }, 'Delete all')); })(), h('h3', {}, 'Change admin password'), h('div', { class: 'row' }, cur, nw, h('button', { class: 'btn primary', onclick: async () => { try { await api('/password', { method: 'POST', body: { current: cur.value, next: nw.value } }); pm.textContent = 'Password changed.'; cur.value = nw.value = ''; } catch (e) { pm.textContent = e.message; } } }, 'Change')), pm));
  },
  async audit() { const a = await api('/audit'); return h('div', { class: 'card' }, h('h3', {}, 'Admin audit log'), table([{ t: 'When', f: r => when(r.ts) }, { t: 'Who', f: r => r.actor }, { t: 'Action', f: r => r.action }, { t: 'Detail', c: 'msg', f: r => r.detail }], a.rows)); }
};
function modal(title, body) {
  const m = h('div', { style: 'position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:50;display:grid;place-items:center;padding:16px', onclick: e => { if (e.target === m) m.remove(); } },
    h('div', { class: 'card', style: 'max-width:860px;width:100%;max-height:88vh;overflow:auto;background:var(--card,#fff)' }, h('div', { class: 'row' }, h('h3', {}, title), h('button', { class: 'btn sm', onclick: () => m.remove() }, 'Close')), body));
  document.body.append(m);
}
async function timeline(sid) {
  const d = await api('/sessions/' + sid), s = d.session, t0 = s.started;
  modal('Session ' + sid.slice(0, 8) + ' · ' + when(s.started), table([{ t: 'After', f: r => '+' + Math.round((r.ts - t0) / 1000) + ' s' }, { t: 'Event', f: r => h('span', { class: 'tag' + (r.type === 'error' ? ' bad' : '') }, r.type) }, { t: 'What', f: r => [r.tool, r.section, r.detail, r.path, r.msg].filter(Boolean).join(' · ') }, { t: 'Result', f: r => r.ok == null ? '' : r.ok ? 'ok' : 'failed' }, { t: 'Took', n: 1, f: r => r.ms != null ? (r.ms / 1000).toFixed(1) + ' s' : '' }], d.events, 'No events.'));
}
async function accountDetail(id) {
  const d = await api('/accounts/' + id), u = d.user;
  return h('div', {}, h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: () => load() }, '← All accounts'), h('b', {}, u.name || u.email), h('span', { class: 'muted' }, u.email || ''),
      h('button', { class: 'btn sm', onclick: async () => { await api('/accounts/' + id + '/disable', { method: 'POST', body: { disabled: !u.disabled } }); VIEWS._av = id; load(); } }, u.disabled ? 'Enable account' : 'Disable account'),
      h('button', { class: 'btn sm danger', onclick: async () => { if (confirm('Delete this account and its saved biodata? Their past activity stays, without the link to them.')) { await api('/accounts/' + id, { method: 'DELETE' }); load(); } } }, 'Delete account')),
    h('div', { class: 'grid' }, stat('Joined', when(u.created), 'via ' + (u.signup_via || '?'), 'g'), stat('Last sign-in', ago(u.last_login), num(u.logins) + ' sign-ins', 'o'), stat('Linked logins', d.identities.map(i => i.provider).join(', ') || 'email only', '', '')),
    h('div', { class: 'two' }, h('div', { class: 'card' }, h('h3', {}, 'Tools used'), table([{ t: 'Tool', f: r => r.tool }, { t: 'Runs', n: 1, f: r => num(r.runs) }, { t: 'Failed', n: 1, f: r => num(r.fails) }], d.tools, 'No tool runs.')),
      h('div', { class: 'card' }, h('h3', {}, 'Sessions'), table([{ t: 'Started', f: r => when(r.started) }, { t: 'Actions', n: 1, f: r => num(r.events) }, { t: '', f: r => h('button', { class: 'btn sm', onclick: () => timeline(r.sid) }, 'Timeline') }], d.sessions, 'None.'))),
    h('div', { class: 'card' }, h('h3', {}, 'Everything this person did (all devices)'), table([{ t: 'When', f: r => when(r.ts) }, { t: 'Event', f: r => h('span', { class: 'tag' + (r.type === 'error' ? ' bad' : '') }, r.type) }, { t: 'What', f: r => [r.tool, r.section, r.detail, r.msg].filter(Boolean).join(' · ') }], d.events, 'None.')));
}
async function userDetail(vid) {
  const d = await api('/users/' + vid);
  return h('div', {}, h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: () => load() }, '← All users'), h('b', {}, 'User ' + vid.slice(0, 8))),
    h('div', { class: 'two' }, h('div', { class: 'card' }, h('h3', {}, 'Tools used'), table([{ t: 'Tool', f: r => r.tool }, { t: 'Runs', n: 1, f: r => num(r.runs) }, { t: 'Failed', n: 1, f: r => num(r.fails) }], d.tools, 'No tool runs.')),
      h('div', { class: 'card' }, h('h3', {}, 'Sessions'), table([{ t: 'Started', f: r => when(r.started) }, { t: 'Actions', n: 1, f: r => num(r.events) }, { t: '', f: r => h('button', { class: 'btn sm', onclick: () => timeline(r.sid) }, 'Timeline') }], d.sessions, 'None.'))),
    h('div', { class: 'card' }, h('h3', {}, 'Latest events'), table([{ t: 'When', f: r => when(r.ts) }, { t: 'Event', f: r => h('span', { class: 'tag' + (r.type === 'error' ? ' bad' : '') }, r.type) }, { t: 'What', f: r => [r.tool, r.section, r.detail, r.msg].filter(Boolean).join(' · ') }], d.events, 'None.')));
}
async function bioDetail(vid) {
  const r = await api('/biodata/' + vid), d = r.data, flat = [];
  const walk = (o, p) => { for (const k in o) { const v = o[k]; if (v && typeof v === 'object') walk(v, p ? p + ' › ' + k : k); else if (v !== '' && v != null && v !== false) flat.push([p ? p + ' › ' + k : k, String(v)]); } };
  walk(d, ''); modal((r.name || 'Biodata') + ' · template #' + ((r.tpl || 0) + 1), table([{ t: 'Field', f: x => x[0] }, { t: 'Value', f: x => x[1].slice(0, 300) }], flat, 'Empty.'));
}
const TITLES = { overview: 'Overview', tools: 'Tools used', errors: 'Error tracking', uploads: 'Server uploads', visitors: 'Visitors', accounts: 'Accounts', sessions: 'Sessions', users: 'Users', biodata: 'Saved biodata', activity: 'Live activity', revenue: 'Revenue', settings: 'Settings', audit: 'Audit log' };
let page = location.hash.slice(1); if (!VIEWS[page]) page = 'overview';
async function load() {
  $('#title').textContent = TITLES[page]; $('#nav').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.p === page));
  const v = $('#view'); try { const el = await VIEWS[page](); v.replaceChildren(el); } catch (e) { if (e.message !== 'auth') v.replaceChildren(h('div', { class: 'card err' }, e.message)); }
}
function showLogin() { $('#app').classList.add('hidden'); $('#login').classList.remove('hidden'); }
async function boot() {
  try { const me = await api('/me'); CUR = me.currency; $('#who').textContent = me.user; $('#login').classList.add('hidden'); $('#app').classList.remove('hidden');
    $('#nav').replaceChildren(...Object.keys(TITLES).map(k => h('button', { 'data-p': k, onclick: () => { page = k; location.hash = k; load(); } }, TITLES[k]))); load();
  } catch { showLogin(); }
}
$('#lf').addEventListener('submit', async e => { e.preventDefault(); $('#le').textContent = ''; try { await api('/login', { method: 'POST', body: { user: $('#lu').value, password: $('#lp').value } }); $('#lp').value = ''; boot(); } catch (x) { $('#le').textContent = x.message; } });
$('#out').addEventListener('click', async () => { await api('/logout', { method: 'POST', body: {} }).catch(() => 0); showLogin(); });
$('#ref').addEventListener('click', load); $('#days').addEventListener('change', load);
setInterval(() => { if (page === 'overview' || page === 'activity' || page === 'sessions') load(); }, 30000);
boot();
