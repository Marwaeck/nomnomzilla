// Versionsanzeige und Update-Hinweis.
// Als Homescreen-App fehlt der Neu-laden-Knopf des Browsers, und iOS/Android holen
// die App oft nur aus dem Speicher zurück. Deshalb vergleicht die Seite ihre
// eingebaute Build-Kennung regelmäßig mit dem Server und bietet ein Update an.
(() => {
  const meta = n => document.querySelector(`meta[name="${n}"]`)?.content || '';
  const mine = { version: meta('nnz-version'), build: meta('nnz-build') };
  const $ = s => document.querySelector(s);
  let latest = null;

  const reload = () => {
    const u = new URL(location.href);
    u.searchParams.set('v', latest?.build || Date.now().toString(36));
    location.replace(u.pathname + u.search + u.hash);
  };

  async function check() {
    try {
      const r = await fetch('api/version', { cache: 'no-store' });
      if (!r.ok) return null;
      latest = await r.json();
      const newer = !!latest.build && latest.build !== mine.build;
      const bar = $('#upd');
      if (bar) {
        bar.hidden = !newer;
        $('#updTxt').textContent = latest.version !== mine.version
          ? `Neue Version ${latest.version} ist da.`
          : 'Eine neue Version ist da.';
      }
      return newer;
    } catch (_) { return null; }
  }

  function setup() {
    $('#verTxt').textContent = `Version ${mine.version} (${mine.build})`;
    $('#updGo').addEventListener('click', reload);
    $('#updX').addEventListener('click', () => { $('#upd').hidden = true; });
    $('#verChk').addEventListener('click', async e => {
      const b = e.currentTarget; b.disabled = true; b.textContent = 'Suche …';
      const newer = await check();
      b.disabled = false; b.textContent = 'Nach Update suchen';
      if (newer) return;
      $('#verNote').textContent = newer === null
        ? 'Server gerade nicht erreichbar.'
        : 'Du hast schon die neueste Version.';
      setTimeout(() => { $('#verNote').textContent = ''; }, 5000);
    });
    $('#verReload').addEventListener('click', reload);
    // Automatische Sicherung auf dem Server (nicht in der Demo)
    fetch('api/config', { cache: 'no-store' }).then(r => r.json()).then(c => {
      const b = c?.backups; if (!b) return;
      const el = $('#bakTxt'); el.hidden = false;
      el.textContent = !b.keep ? 'Automatische Sicherung aus'
        : b.last ? `Automatische Sicherung: zuletzt ${b.last.split('-').reverse().join('.')} (${b.count} von max. ${b.keep})`
        : 'Automatische Sicherung: an';
    }).catch(() => {});
    setTimeout(check, 2000);
    setInterval(() => { if (!document.hidden) check(); }, 15 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    addEventListener('pageshow', e => { if (e.persisted) check(); });
    addEventListener('online', check);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup); else setup();
})();
