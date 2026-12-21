/* Icons on the section tabs and footer, so every control has a picture as well as a word. */
(function () {
  const P = {
    img: '<path d="M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 4"/><circle cx="9" cy="8.5" r="1"/>',
    pdf: '<path d="M6 2h9l5 5v15H6zM14 2v6h6M9 14h6M9 18h6"/>',
    cam: '<path d="M4 7h3l2-3h6l2 3h3v13H4z"/><circle cx="12" cy="13" r="4"/>',
    more: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
    studio: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    bgs: '<path d="m12 2 10 6-10 6L2 8zM2 14l10 6 10-6"/>',
    bio: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M5 17c.5-2 2-3 4-3s3.5 1 4 3M15 9h4M15 13h4"/>',
    suite: '<path d="M4 4h12l4 4v12H4zM8 12h8M8 16h5"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'
  };
  const svg = k => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-3px;margin-right:6px;flex:none">' + P[k] + '</svg>';
  addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.tab').forEach(b => {
      if (b.querySelector('svg')) return; const k = b.dataset.sec || (/camera/i.test(b.textContent) ? 'cam' : ''); if (!P[k]) return;
      b.insertAdjacentHTML('afterbegin', svg(k)); b.style.display = 'inline-flex'; b.style.alignItems = 'center';
    });
    const pv = document.getElementById('privacy'); if (pv && !pv.querySelector('svg')) pv.insertAdjacentHTML('afterbegin', svg('lock'));
  });
})();
