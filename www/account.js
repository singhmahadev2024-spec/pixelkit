/* Sign up / sign in: email + password, or Google / GitHub / Microsoft when the server has them set up.
   The token is kept on this device and sent with usage events, so the person's activity belongs to their account. */
(function () {
  'use strict';
  const LS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { } return null; };
  const NAT = window.PKNative || null, subs = [];
  let token = LS('pk-token') || '', user = (() => { try { return JSON.parse(LS('pk-user') || 'null'); } catch { return null; } })();
  const api = () => (window.PK && PK.api) || '';
  const post = async (path, body) => { const r = await fetch(api() + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify({ vid: PK.vid(), ...body }) }); const j = await r.json().catch(() => ({})); if (!r.ok || j.ok === false) throw new Error(j.error || 'Something went wrong. Try again.'); return j; };
  const set = (t, u) => { token = t || ''; user = u || null; LS('pk-token', t || null); LS('pk-user', u ? JSON.stringify(u) : null); paint(); subs.forEach(f => { try { f(user); } catch { } }); };
  const toast = m => { const t = document.getElementById('toast'); if (t) { t.textContent = m; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 3000); } };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function refresh() { if (!token || !api()) return; try { const r = await fetch(api() + '/api/auth/me', { headers: { Authorization: 'Bearer ' + token } }); if (r.status === 401) set('', null); else if (r.ok) { const j = await r.json(); user = j.user; LS('pk-user', JSON.stringify(user)); paint(); } } catch { /* offline: keep what we have */ } }

  async function exchange(code) { try { const j = await post('/api/auth/exchange', { code }); set(j.token, j.user); toast('Signed in as ' + (j.user.name || j.user.email)); const S = window.Swal; if (S && S.isVisible()) S.close(); } catch (e) { toast(e.message); } }
  window.PKAuthCode = exchange;   // called by the Android shell after the browser sign-in returns
  addEventListener('message', e => { try { if (e.data && e.data.pkAuth && api() && e.origin === new URL(api(), location.href).origin) exchange(e.data.pkAuth); } catch { } });

  const NAMES = { google: 'Google', github: 'GitHub', microsoft: 'Microsoft' };
  function startOAuth(p) {
    const url = `${api()}/api/auth/start/${p}?mode=${NAT ? 'app' : 'popup'}&vid=${PK.vid()}`;
    if (NAT) NAT.openUrl(url); else if (!window.open(url, 'pk-auth', 'width=480,height=680')) location.assign(url);
  }

  async function open() {
    if (!api() || !window.PK) { toast('Accounts need the online version of Sutrapix.'); return; }
    const { S, base } = await PK.ui();
    if (user) {
      const r = await S.fire({ ...base, title: esc(user.name || 'Your account'), showCancelButton: true, showDenyButton: true, confirmButtonText: 'Sign out', denyButtonText: 'Delete account', cancelButtonText: 'Close', reverseButtons: false,
        html: `<div class="pk-left"><p><b>${esc(user.email || '')}</b><br><small>Sign-in options: ${esc((user.providers || []).join(', '))}</small></p><p>Your activity in Sutrapix is linked to this account. Your saved biodata is restored when you sign in on any device.</p></div>` });
      if (r.isConfirmed) { try { await post('/api/auth/logout', {}); } catch { } set('', null); toast('Signed out.'); }
      else if (r.isDenied) {
        const c = await S.fire({ ...base, icon: 'warning', title: 'Delete your account?', text: 'Your account and saved biodata are removed from our servers. This cannot be undone.', input: user.providers.includes('email') ? 'password' : undefined, inputPlaceholder: 'Your password', showCancelButton: true, confirmButtonText: 'Delete', confirmButtonColor: '#c0392b' });
        if (c.isConfirmed) { try { await post('/api/auth/delete', { password: c.value || '' }); set('', null); toast('Your account was deleted.'); } catch (e) { toast(e.message); } }
      }
      return;
    }
    let prov = { oauth: [] }; try { prov = await (await fetch(api() + '/api/auth/providers')).json(); } catch { toast('Could not reach Sutrapix. Check your connection.'); return; }
    let mode = 'in';
    const html = () => `<form id="pk-af" class="pk-left" style="display:grid;gap:10px">
      <div style="display:flex;gap:6px"><button type="button" data-m="in" class="swal2-styled" style="flex:1;margin:0;${mode === 'in' ? 'background:#138808;color:#fff;border:1px solid #138808' : 'background:#fff;color:#1a2a1b;border:1px solid #cfd6cc'}">Sign in</button><button type="button" data-m="up" class="swal2-styled" style="flex:1;margin:0;${mode === 'up' ? 'background:#138808;color:#fff;border:1px solid #138808' : 'background:#fff;color:#1a2a1b;border:1px solid #cfd6cc'}">Create account</button></div>
      ${mode === 'up' ? '<input id="pk-n" class="swal2-input" style="margin:0;width:100%" placeholder="Your name" autocomplete="name" maxlength="60">' : ''}
      <input id="pk-e" class="swal2-input" style="margin:0;width:100%" type="email" placeholder="Email" autocomplete="email" required>
      <input id="pk-p" class="swal2-input" style="margin:0;width:100%" type="password" placeholder="Password (8+ characters)" autocomplete="${mode === 'up' ? 'new-password' : 'current-password'}" required minlength="8">
      <div id="pk-err" style="color:#c0392b;min-height:1.2em;font-size:13px" role="alert"></div>
      <button type="submit" class="swal2-confirm swal2-styled" style="margin:0;background:#138808;color:#fff">${mode === 'up' ? 'Create account' : 'Sign in'}</button>
      ${prov.oauth.length ? '<div style="text-align:center;font-size:13px;color:#6b7a6d">or continue with</div><div style="display:grid;gap:8px">' + prov.oauth.map(p => `<button type="button" data-o="${p}" class="swal2-styled" style="margin:0;background:#fff;color:#1a2a1b;border:1px solid #cfd6cc">${NAMES[p] || p}</button>`).join('') + '</div><details style="font-size:13px"><summary>Browser opened but nothing happened?</summary><input id="pk-c" class="swal2-input" style="margin:8px 0 0;width:100%" placeholder="Paste the sign-in code"></details>' : ''}
      <small style="color:#6b7a6d">Your activity in Sutrapix is linked to your account. Files you process never leave your device.</small></form>`;
    const draw = () => { const box = S.getHtmlContainer(); box.innerHTML = html(); wire(); };
    const wire = () => {
      const box = S.getHtmlContainer();
      box.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { mode = b.dataset.m; draw(); });
      box.querySelectorAll('[data-o]').forEach(b => b.onclick = () => startOAuth(b.dataset.o));
      const c = box.querySelector('#pk-c'); if (c) c.onchange = () => { if (c.value.trim()) exchange(c.value.trim()); };
      box.querySelector('#pk-af').onsubmit = async e => { e.preventDefault(); const err = box.querySelector('#pk-err'); err.textContent = ''; try { const j = await post(mode === 'up' ? '/api/auth/signup' : '/api/auth/login', { email: box.querySelector('#pk-e').value, password: box.querySelector('#pk-p').value, name: (box.querySelector('#pk-n') || {}).value || '' }); set(j.token, j.user); S.close(); toast((mode === 'up' ? 'Welcome, ' : 'Welcome back, ') + (j.user.name || j.user.email)); } catch (x) { err.textContent = x.message; } };
    };
    S.fire({ ...base, title: 'Your Sutrapix account', html: html(), showConfirmButton: false, showCloseButton: true, didOpen: wire });
  }

  let btn;
  function paint() { if (!btn) return; const on = !!user; btn.textContent = on ? (user.name || user.email || '?').trim().charAt(0).toUpperCase() : 'Sign in'; btn.title = on ? 'Account: ' + (user.email || user.name) : 'Sign in or create an account'; btn.classList.toggle('in', on); }
  function mount() {
    if (!api() || document.documentElement.dataset.native) return;   // the Android app has its own account entry in the menu
    const th = document.getElementById('theme'); if (!th) return;
    btn = document.createElement('button'); btn.id = 'account'; btn.type = 'button'; btn.onclick = open; th.parentNode.insertBefore(btn, th); paint();
  }
  window.PKAccount = { token: () => token, user: () => user, open, refresh, onChange: f => subs.push(f), headers: () => token ? { Authorization: 'Bearer ' + token } : {} };
  const start = () => { mount(); refresh(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
