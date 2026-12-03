'use strict';
/* Finds the newest Sutrapix release on GitHub and the right download for this computer. Pure functions + one network call, so it is easy to test. */
const num = v => String(v || '').replace(/^v/i, '').split(/[.\-+]/).slice(0, 3).map(x => parseInt(x, 10) || 0);
/** > 0 when a is newer than b ("v1.2.1" vs "1.2.0"). */
function compareVersions(a, b) { const x = num(a), y = num(b); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0 ? 1 : -1; } return 0; }
/** Best download for a platform: win32 installer, macOS dmg, Linux AppImage, Android apk. */
function pickAsset(assets, platform) {
  const by = re => (assets || []).find(a => re.test(a.name || ''));
  const a = platform === 'win32' ? by(/setup.*\.exe$/i) || by(/\.exe$/i) : platform === 'darwin' ? by(/\.dmg$/i) : platform === 'android' ? by(/\.apk$/i) : by(/\.appimage$/i);
  return a ? { name: a.name, url: a.browser_download_url, size: a.size } : null;
}
async function latestRelease(repo, fetchFn, platform) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo || '')) throw new Error('No update source is configured');
  const r = await fetchFn(`https://api.github.com/repos/${repo}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
  if (r.status === 404) return null;                       // no release published yet
  if (!r.ok) throw new Error('GitHub answered ' + r.status);
  const j = await r.json();
  return { version: String(j.tag_name || '').replace(/^v/i, ''), name: j.name || j.tag_name, notes: String(j.body || '').slice(0, 600), page: j.html_url, asset: pickAsset(j.assets, platform) };
}
module.exports = { compareVersions, pickAsset, latestRelease };
