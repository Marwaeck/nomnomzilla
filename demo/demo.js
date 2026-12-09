// Live-Demo für die Projektseite: Die App läuft hier ohne Server.
// Dieses Skript wird vor local.js geladen und beantwortet die Anfragen an api/…
// direkt im Browser. Die Rezepte liegen nur im localStorage dieses Browsers.
(() => {
  const KEY = 'nnz-demo-rezepte';
  const meta = n => document.querySelector(`meta[name="${n}"]`)?.content || '';
  let mem = null;

  const load = () => {
    if (mem) return mem;
    try { const s = localStorage.getItem(KEY); if (s) return (mem = JSON.parse(s)); } catch (_) {}
    return null;
  };
  const store = list => {
    mem = list;
    try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (_) {}
    listeners.forEach(fn => fn());
  };
  const seed = fetch('rezepte.json').then(r => r.json()).then(list => { if (!load()) store(list); });
  // Papierkorb der Demo, ebenfalls nur im localStorage
  const TKEY = 'nnz-demo-papierkorb';
  const loadTrash = () => { try { return JSON.parse(localStorage.getItem(TKEY) || '[]').filter(r => r.deletedAt > Date.now() - 30 * 864e5); } catch (_) { return []; } };
  const storeTrash = t => { try { localStorage.setItem(TKEY, JSON.stringify(t)); } catch (_) {} };
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  // Live-Abgleich: Änderungen aus anderen Tabs kommen über das storage-Ereignis
  const listeners = new Set();
  addEventListener('storage', e => { if (e.key === KEY) { mem = null; listeners.forEach(fn => fn()); } });
  window.EventSource = class {
    constructor() { this.readyState = 1; setTimeout(() => this.onopen?.(), 0); }
    addEventListener(type, fn) { if (type === 'changed') listeners.add(fn); }
    close() { this.readyState = 2; }
  };

  const ok = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    const base = new URL('api/', location.href).pathname;
    if (!url.pathname.startsWith(base)) return realFetch(input, init);
    const p = url.pathname.slice(base.length), method = (init.method || 'GET').toUpperCase();
    const body = init.body ? JSON.parse(init.body) : null;
    if (p === 'config') return ok({ ai: false, model: null, version: meta('nnz-version'), build: meta('nnz-build') });
    if (p === 'version') return ok({ version: meta('nnz-version'), build: meta('nnz-build') });
    await seed;
    const list = load() || [];
    if (p === 'recipes' && method === 'GET') return ok(list);
    if (p === 'recipes' && method === 'POST') {
      const items = Array.isArray(body) ? body : [body];
      const ids = items.map(r => { const id = r.id && !list.some(x => x.id === r.id) ? String(r.id) : newId(); list.push({ ...r, id }); return id; });
      store(list);
      return ok(Array.isArray(body) ? { ids } : { id: ids[0] }, 201);
    }
    const m = /^recipes\/(.+)$/.exec(p);
    if (m) {
      const id = decodeURIComponent(m[1]), i = list.findIndex(x => x.id === id);
      if (method === 'GET') return i < 0 ? ok({ code: 'not_found' }, 404) : ok(list[i]);
      if (method === 'PUT') { if (i < 0) list.push({ ...body, id }); else list[i] = { ...body, id }; store(list); return ok({ id }); }
      if (method === 'PATCH') { if (i < 0) return ok({ code: 'not_found' }, 404); list[i] = { ...list[i], ...body, id }; store(list); return ok({ id }); }
      if (method === 'DELETE') {
        if (i >= 0) { storeTrash(loadTrash().filter(t => t.id !== id).concat({ ...list[i], deletedAt: Date.now() })); list.splice(i, 1); }
        store(list); return ok({ id, trash: i >= 0 });
      }
    }
    if (p === 'trash' && method === 'GET') return ok({ days: 30, items: loadTrash().sort((a, b) => b.deletedAt - a.deletedAt) });
    if (p === 'trash' && method === 'DELETE') { storeTrash([]); store(list); return ok({ count: 0 }); }
    const t = /^trash\/([^/]+)(\/restore)?$/.exec(p);
    if (t) {
      const id = decodeURIComponent(t[1]), trash = loadTrash(), item = trash.find(x => x.id === id);
      if (!item) return ok({ code: 'not_found' }, 404);
      storeTrash(trash.filter(x => x !== item));
      if (t[2]) { const { deletedAt, ...r } = item; const nid = list.some(x => x.id === id) ? newId() : id; list.push({ ...r, id: nid }); store(list); return ok({ id: nid }); }
      store(list); return ok({ id });
    }
    return ok({ code: 'not_found' }, 404);
  };

  // „Sicherung herunterladen“ ist in der App ein Link auf api/backup
  document.addEventListener('click', e => {
    const a = e.target.closest?.('a[href="api/backup"]');
    if (!a) return;
    e.preventDefault();
    const blob = new Blob([JSON.stringify(load() || [], null, 1)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob); link.download = 'nomnomzilla-demo.json';
    document.body.append(link); link.click(); link.remove();
  });

  // Hinweisleiste oben
  const bar = () => {
    if (new URLSearchParams(location.search).has('nobar')) return;
    const css = document.createElement('style');
    css.textContent = `.nnz-demo{position:sticky;top:0;z-index:50;display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;justify-content:center;padding:8px 14px;background:#2A2320;color:#FFFDF8;font:600 14px/1.4 Inter,system-ui,sans-serif;text-align:center}
.nnz-demo a,.nnz-demo button{color:inherit;font:inherit;background:none;border:0;padding:0;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.nnz-demo b{background:#F2A68F;color:#2A2320;border-radius:6px;padding:1px 7px;font-weight:800}`;
    const el = document.createElement('div');
    el.className = 'nnz-demo';
    el.innerHTML = '<span><b>Demo</b> Ausprobieren erlaubt: Änderungen bleiben nur in diesem Browser.</span>'
      + '<span><button type="button" data-reset>Beispielrezepte zurücksetzen</button> · <a href="../#installieren">Selbst installieren</a></span>';
    el.querySelector('[data-reset]').onclick = async () => {
      try { localStorage.removeItem(KEY); } catch (_) {}
      mem = null; await fetch('rezepte.json').then(r => r.json()).then(store);
    };
    document.head.append(css); document.body.prepend(el);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bar); else bar();
})();
