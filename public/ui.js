// NomNomZilla – Oberfläche 2.0: Design-Umschalter, mitwandernde Suchleiste,
// untere Leiste fürs Handy und Einblend-Animation. Rein optisch: alle Knöpfe
// rufen die vorhandenen Knöpfe der App auf, es gibt keine eigene Logik.
(() => {
  const KEY = 'nnz.theme';
  const root = document.documentElement;
  const modes = ['auto', 'light', 'dark'];
  const label = { auto: 'Design: automatisch', light: 'Design: hell', dark: 'Design: dunkel' };
  const icon = {
    auto: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/></svg>',
    light: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    dark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>'
  };
  let mode = 'auto';
  try { mode = localStorage.getItem(KEY) || 'auto'; } catch (_) {}
  if (!modes.includes(mode)) mode = 'auto';

  const dark = () => mode === 'dark' || (mode === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  function apply() {
    if (mode === 'auto') delete root.dataset.theme; else root.dataset.theme = mode;
    // Statusleiste der Homescreen-App passend einfärben
    document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute('content', dark() ? '#7d4434' : '#F2A68F'));
  }
  apply();
  root.classList.add('nnz-intro');
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', apply);

  const ready = fn => document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', fn) : fn();
  ready(() => {
    const $ = s => document.querySelector(s);

    /* Design-Umschalter in der Werkzeugleiste */
    const tools = $('.tools');
    if (tools) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip nnz-theme';
      const show = () => { b.innerHTML = icon[mode] + '<span>' + label[mode].replace('Design: ', '') + '</span>'; b.title = label[mode] + ' (tippen zum Wechseln)'; b.setAttribute('aria-label', label[mode]); };
      show();
      b.addEventListener('click', () => {
        mode = modes[(modes.indexOf(mode) + 1) % modes.length];
        try { localStorage.setItem(KEY, mode); } catch (_) {}
        apply(); show();
      });
      const count = $('#count');
      tools.insertBefore(b, count || null);
    }

    /* Kürzerer Platzhalter in der Suche auf schmalen Bildschirmen */
    const qIn = $('#q');
    if (qIn) {
      const long = qIn.placeholder, mq = matchMedia('(max-width: 600px)');
      const ph = () => { qIn.placeholder = mq.matches ? 'Suchen …' : long; };
      ph(); mq.addEventListener?.('change', ph);
    }

    /* Suchleiste bleibt beim Scrollen oben stehen */
    const top = $('.top'), bar = $('.top .bar'), q = $('#q') || bar?.firstElementChild;
    if (top && bar && q) {
      // So weit nach oben schieben, dass nur noch die Suchzeile zu sehen ist
      const measure = () => root.style.setProperty('--hdr-off', Math.max(0, q.offsetTop - 12) + 'px');
      measure();
      addEventListener('resize', measure);
      document.fonts?.ready.then(measure);
      new ResizeObserver(measure).observe(top);
      const onScroll = () => top.classList.toggle('stuck', scrollY > q.offsetTop - 14);
      addEventListener('scroll', onScroll, { passive: true });
      onScroll();
    }

    /* Untere Leiste fürs Handy: ruft die vorhandenen Knöpfe auf */
    const svg = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
    const items = [
      { t: 'Rezepte', on: true, i: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5z"/><path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z"/>', go: () => scrollTo({ top: 0, behavior: 'smooth' }) },
      { t: 'Wochenplan', src: '.bar [data-open-week]', i: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>' },
      { t: 'Heute?', src: '#wizBtn', hero: true, i: '<path d="M12 3c.6 3.4 2.6 5.4 6 6-3.4.6-5.4 2.6-6 6-.6-3.4-2.6-5.4-6-6 3.4-.6 5.4-2.6 6-6z" fill="currentColor"/><path d="M18.5 15.5c.3 1.5 1 2.2 2.5 2.5-1.5.3-2.2 1-2.5 2.5-.3-1.5-1-2.2-2.5-2.5 1.5-.3 2.2-1 2.5-2.5z" fill="currentColor"/>' },
      { t: 'Einkauf', src: '.bar [data-open-shop]', badge: true, i: '<path d="M5 8h14l-1.2 10.2A2 2 0 0 1 15.8 20H8.2a2 2 0 0 1-2-1.8z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>' },
      { t: 'Neu', src: '#newBtn', i: '<circle cx="12" cy="12" r="8.5"/><path d="M12 8v8M8 12h8"/>' }
    ];
    const nav = document.createElement('nav');
    nav.className = 'nnz-nav'; nav.setAttribute('aria-label', 'Schnellzugriff');
    for (const it of items) {
      const src = it.src && $(it.src);
      if (it.src && !src) continue;
      const b = document.createElement('button');
      b.type = 'button';
      if (it.on) { b.className = 'on'; b.setAttribute('aria-current', 'page'); }
      if (it.hero) b.className = 'hero';
      b.innerHTML = svg(it.i) + `<span>${it.t}</span>` + (it.badge ? '<b class="pl-badge"></b>' : '');
      b.addEventListener('click', () => (it.go ? it.go() : src.click()));
      if (src) {
        // Sichtbarkeit (z. B. "Neu" nur mit Schreibrecht) und Zähler der Einkaufsliste übernehmen
        const sync = () => {
          b.hidden = src.hidden;
          const n = src.querySelector('[data-pl-badge]'); const nb = b.querySelector('.pl-badge');
          if (n && nb) nb.textContent = n.textContent;
        };
        sync();
        new MutationObserver(sync).observe(src, { attributes: true, attributeFilter: ['hidden'], subtree: true, childList: true, characterData: true });
      }
      nav.appendChild(b);
    }
    document.body.appendChild(nav);
    nav.style.gridTemplateColumns = `repeat(${nav.children.length},1fr)`;
    root.classList.add('nnz-has-nav');


    /* Import: Statusmeldung und Protokollzeilen bekommen ein Symbol (nur Optik, Text bleibt) */
    const note = $('#impNote'), log = $('#impLog');
    if (note) {
      const kind = t => !t ? '' : /…$|\.\.\.$/.test(t) ? 'busy'
        : /nicht|fehlgeschlagen|Fehler|Keine Rezepte|zu viele|kein|Bitte /i.test(t) ? 'err'
        : /importiert|ergänzt|gespeichert/i.test(t) ? 'ok' : 'info';
      const set = () => { const k = kind(note.textContent.trim()); if (k) note.dataset.s = k; else delete note.dataset.s; window.__nnzLog?.(); };
      new MutationObserver(set).observe(note, { childList: true, characterData: true, subtree: true });
      set();
    }
    if (log) {
      const mark = li => {
        if (li.dataset.s) return;
        const tn = li.firstChild, t = li.textContent.trim();
        let k = 'file';
        const m = tn && tn.nodeType === 3 && /^([✓✗–])\s*/.exec(tn.textContent);
        if (m) { k = m[1] === '✓' ? 'ok' : m[1] === '✗' ? 'err' : 'skip'; tn.textContent = tn.textContent.slice(m[0].length); }
        else if (/Fehler|nicht gelesen|nicht an Claude|nur ein Bild|nur Bilder/i.test(t)) k = 'err';
        else if (/…$/.test(t)) k = 'busy';
        li.dataset.s = k;
      };
      const refresh = window.__nnzLog = () => {
        const items = [...log.children];
        items.forEach(mark);
        // Nur die letzte Zeile darf sich noch drehen
        items.slice(0, -1).forEach(li => { if (li.dataset.s === 'busy') li.dataset.s = 'file'; });
        if (!document.querySelector('#impNote[data-s=busy]') && items.at(-1)?.dataset.s === 'busy') items.at(-1).dataset.s = 'file';
      };
      new MutationObserver(refresh).observe(log, { childList: true });
    }

    /* Einblend-Animation nur beim ersten Laden, nicht bei jeder Suche */
    const list = $('#list');
    if (list) {
      const mo = new MutationObserver(() => {
        if (!list.querySelector('.tile')) return;
        mo.disconnect();
        setTimeout(() => root.classList.remove('nnz-intro'), 1200);
      });
      mo.observe(list, { childList: true });
      setTimeout(() => root.classList.remove('nnz-intro'), 12000);
    }
  });
})();
