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
  const listeners = new Set(), planListeners = new Set();
  addEventListener('storage', e => {
    if (e.key === KEY) { mem = null; listeners.forEach(fn => fn()); }
    if (e.key === PKEY) planListeners.forEach(fn => fn());
  });
  window.EventSource = class {
    constructor() { this.readyState = 1; setTimeout(() => this.onopen?.(), 0); }
    addEventListener(type, fn) { if (type === 'changed') listeners.add(fn); if (type === 'plan') planListeners.add(fn); }
    close() { this.readyState = 2; }
  };

  // Einkaufsliste und Wochenplan der Demo
  const PKEY = 'nnz-demo-plan';
  const getPlan = () => { try { return JSON.parse(localStorage.getItem(PKEY)) || { shopping: [], week: {} }; } catch (_) { return { shopping: [], week: {} }; } };
  const putPlan = p => { try { localStorage.setItem(PKEY, JSON.stringify(p)); } catch (_) {} setTimeout(() => planListeners.forEach(fn => fn()), 0); };

  // Fotos der Demo liegen als Daten-URL im localStorage
  const PHKEY = 'nnz-demo-foto-';
  window.NNZPhotoUrl = f => { try { return localStorage.getItem(PHKEY + f) || ''; } catch (_) { return ''; } };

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
    if (p === 'plan' && method === 'GET') return ok(getPlan());
    if (p === 'shopping' && method === 'POST') {
      const pl = getPlan();
      const items = (body.items || [body]).map(i => ({ id: i.id || newId(), n: i.n, a: i.a || '', rid: i.rid || null, rt: i.rt || '', done: false, by: i.by || body.by || '', at: Date.now() }));
      pl.shopping.push(...items); putPlan(pl); return ok({ ids: items.map(i => i.id) }, 201);
    }
    if (p === 'shopping/bulk' && method === 'POST') {
      const pl = getPlan(), ids = new Set(body.ids || []);
      if (body.remove === 'all') pl.shopping = [];
      else if (body.remove === 'done') pl.shopping = pl.shopping.filter(i => !i.done);
      else if (body.remove) pl.shopping = pl.shopping.filter(i => !ids.has(i.id));
      else for (const i of pl.shopping) if (ids.has(i.id)) i.done = !!body.done;
      putPlan(pl); return ok({ ok: true });
    }
    const sm = /^shopping\/(.+)$/.exec(p);
    if (sm) {
      const pl = getPlan(), i = pl.shopping.findIndex(x => x.id === sm[1]);
      if (i >= 0) { if (method === 'DELETE') pl.shopping.splice(i, 1); else Object.assign(pl.shopping[i], body); putPlan(pl); }
      return ok({ id: sm[1] });
    }
    const wm = /^week\/(\d{4}-\d{2}-\d{2})$/.exec(p);
    if (wm && method === 'PUT') {
      const pl = getPlan(); if (Array.isArray(body) && body.length) pl.week[wm[1]] = body; else delete pl.week[wm[1]];
      putPlan(pl); return ok({ ok: true });
    }
    if (p === 'photos' && method === 'POST') {
      // Für die Demo kleiner speichern, damit der Browser-Speicher reicht
      const f = newId() + '.jpg';
      const small = await new Promise(res => { const img = new Image(); img.onload = () => { const s = Math.min(1, 900 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = img.width * s; c.height = img.height * s; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', .8)); }; img.onerror = () => res(body.data); img.src = body.data; });
      try { localStorage.setItem(PHKEY + f, small); } catch (_) { return ok({ code: 'too_large' }, 413); }
      return ok({ f }, 201);
    }
    const phm = /^photos\/(.+)$/.exec(p);
    if (phm && method === 'DELETE') { try { localStorage.removeItem(PHKEY + decodeURIComponent(phm[1])); } catch (_) {} return ok({ ok: true }); }
    // Link-Import braucht den Server, der die Rezeptseite abruft
    if (p === 'import-url') return ok({ code: 'demo' }, 503);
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
      if (method === 'PUT') { delete body._base; delete body._force; if (i < 0) list.push({ ...body, id }); else list[i] = { ...body, id }; store(list); return ok({ id }); }
      if (method === 'PATCH') { if (i < 0) return ok({ code: 'not_found' }, 404); list[i] = { ...list[i], ...body, id }; store(list); return ok({ id }); }
      if (method === 'DELETE') {
        if (i >= 0) { storeTrash(loadTrash().filter(t => t.id !== id).concat({ ...list[i], deletedAt: Date.now() })); list.splice(i, 1); }
        store(list); return ok({ id, trash: i >= 0 });
      }
    }
    if (p === 'trash' && method === 'GET') return ok({ days: 30, items: loadTrash().sort((a, b) => b.deletedAt - a.deletedAt) });
    const dropPhotos = r => (r.photos || []).forEach(x => { try { localStorage.removeItem(PHKEY + x.f); } catch (_) {} });
    if (p === 'trash' && method === 'DELETE') { loadTrash().forEach(dropPhotos); storeTrash([]); store(list); return ok({ count: 0 }); }
    const t = /^trash\/([^/]+)(\/restore)?$/.exec(p);
    if (t) {
      const id = decodeURIComponent(t[1]), trash = loadTrash(), item = trash.find(x => x.id === id);
      if (!item) return ok({ code: 'not_found' }, 404);
      storeTrash(trash.filter(x => x !== item));
      if (t[2]) { const { deletedAt, ...r } = item; const nid = list.some(x => x.id === id) ? newId() : id; list.push({ ...r, id: nid }); store(list); return ok({ id: nid }); }
      dropPhotos(item); store(list); return ok({ id });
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
      try { localStorage.removeItem(KEY); localStorage.removeItem(PKEY); localStorage.removeItem('nnz-plan'); localStorage.removeItem('nnz-plan-q'); } catch (_) {}
      mem = null; await fetch('rezepte.json').then(r => r.json()).then(store);
    };
    document.head.append(css); document.body.prepend(el);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bar); else bar();
})();
