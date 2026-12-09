// Einkaufsliste und Wochenplan.
// Beides liegt auf dem Server (api/plan) und ist für die ganze Familie gleich.
// Die Liste wird zusätzlich im Gerät gemerkt: Fällt im Laden das WLAN weg,
// lässt sich weiter abhaken, und die Änderungen gehen raus, sobald der
// Server wieder erreichbar ist.
(() => {
  const $ = s => document.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} }
  };
  const App = () => window.NNZApp || {};
  const toast = m => App().toast?.(m);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  /* ---------- Mengen lesen und zusammenzählen ---------- */
  const FR = { '½': .5, '¼': .25, '¾': .75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': .125 };
  const UNITS = [
    [/^(kg|kilo(gramm)?)$/i, 'g', 1000], [/^(g|gr|gramm)$/i, 'g', 1], [/^mg$/i, 'g', .001],
    [/^(l|liter)$/i, 'ml', 1000], [/^ml$/i, 'ml', 1], [/^cl$/i, 'ml', 10], [/^dl$/i, 'ml', 100],
    [/^el$/i, 'EL', 1], [/^tl$/i, 'TL', 1], [/^(prisen?)$/i, 'Prise', 1], [/^msp\.?$/i, 'Msp.', 1],
    [/^(zehen?)$/i, 'Zehe', 1], [/^(dosen?)$/i, 'Dose', 1], [/^bund$/i, 'Bund', 1], [/^becher$/i, 'Becher', 1],
    [/^(pck\.?|päckchen|packung(en)?|pk\.?)$/i, 'Pck.', 1], [/^(scheiben?)$/i, 'Scheibe', 1], [/^(stück|stk\.?)$/i, '', 1],
    [/^handvoll$/i, 'Handvoll', 1], [/^(tassen?)$/i, 'Tasse', 1], [/^(zweige?)$/i, 'Zweig', 1], [/^(gläser|glas)$/i, 'Glas', 1]
  ];
  const PLURAL = { Zehe: 'Zehen', Dose: 'Dosen', Scheibe: 'Scheiben', Tasse: 'Tassen', Zweig: 'Zweige', Prise: 'Prisen', Glas: 'Gläser' };
  const numOf = s => {
    s = String(s).trim(); let m;
    if ((m = /^(\d+(?:[.,]\d+)?)?\s?([½¼¾⅓⅔⅛])$/.exec(s))) return (m[1] ? parseFloat(m[1].replace(',', '.')) : 0) + FR[m[2]];
    if ((m = /^(\d+)\s?\/\s?(\d+)$/.exec(s))) return +m[1] / +m[2];
    return parseFloat(s.replace(',', '.'));
  };
  // „ca. 200–250 g“ → {v:250,u:'g'}, „2 EL“ → {v:2,u:'EL'}, „3“ → {v:3,u:''}; sonst null
  function qty(a) {
    const t = String(a || '').trim().replace(/^(ca\.|etwa|circa)\s*/i, '');
    if (!t) return null;
    const N = '(?:\\d+(?:[.,]\\d+)?\\s?[½¼¾⅓⅔⅛]?|[½¼¾⅓⅔⅛]|\\d+\\s?/\\s?\\d+)';
    const m = new RegExp(`^(${N})(?:\\s?[–-]\\s?(${N}))?\\s*([A-Za-zÄÖÜäöüß.]*)$`).exec(t);
    if (!m) return null;
    const v = numOf(m[2] || m[1]);
    if (!(v > 0)) return null;
    if (!m[3]) return { v, u: '' };
    const u = UNITS.find(([re]) => re.test(m[3]));
    return u ? { v: v * u[2], u: u[1] } : { v, u: m[3] };
  }
  const nice = v => { const r = v >= 100 ? Math.round(v) : v >= 10 ? Math.round(v * 2) / 2 : Math.round(v * 100) / 100; return String(r).replace('.', ','); };
  const frac = v => { const w = Math.floor(v), r = v - w; const f = [[.25, '¼'], [1 / 3, '⅓'], [.5, '½'], [2 / 3, '⅔'], [.75, '¾']].find(([x]) => Math.abs(x - r) < .04); return f ? (w ? w + ' ' : '') + f[1] : nice(v); };
  function fmtQty(v, u) {
    if (u === 'g') return v >= 1000 ? nice(v / 1000) + ' kg' : nice(v) + ' g';
    if (u === 'ml') return v >= 1000 ? nice(v / 1000) + ' l' : nice(v) + ' ml';
    const n = frac(v);
    return u ? `${n} ${v > 1 && PLURAL[u] ? PLURAL[u] : u}` : n;
  }
  // Name ohne Zusatz: „Zwiebeln, fein gewürfelt“ → „Zwiebeln“
  const baseName = n => String(n || '').replace(/\([^)]*\)/g, '').split(/,| – | - /)[0].replace(/\s+/g, ' ').trim() || String(n || '').trim();
  const keyOf = n => norm(baseName(n)).replace(/knoblauchzehen?/, 'knoblauch').replace(/^(frische[rsn]?|kleine[rsn]?|große[rsn]?|gehackte[rsn]?)\s+/, '').split(' ').map(w => w.length > 4 ? w.replace(/(en|n|e|s)$/, '') : w).join(' ');
  const isWater = n => /^(lauwarmes |warmes |kaltes |heißes |heisses |kochendes )?wasser$/.test(norm(baseName(n)));
  // Gruppenüberschriften in Zutatenlisten („FÜR DEN TEIG“) sind keine Zutaten
  const isHead = i => { const n = String(i.n || ''); return !i.a && n === n.toUpperCase() && /[A-ZÄÖÜ]{3}/.test(n); };

  // „Salz, Pfeffer“ ohne Menge sind zwei Dinge; „Knoblauch, gehackt“ bleibt eins
  function split(i) {
    if (i.a) return [i];
    const parts = String(i.n).split(/,\s*|\s+und\s+/).map(x => x.trim()).filter(Boolean);
    return parts.length > 1 && parts.every(x => /^[A-ZÄÖÜ]/.test(x) && x.length <= 30) ? parts.map(n => ({ a: '', n })) : [i];
  }

  /* ---------- Gänge im Laden ---------- */
  const AISLES = [
    ['Gewürze & Vorrat', 'salz pfeffer öl olivenöl rapsöl essig paprikapulver kreuzkümmel kumin curry zimt muskat oregano gewürz senf sojasauce sojasoße honig ketchup kurkuma lorbeer chiliflocken cayenne garam sauce soße zucker puderzucker vanillezucker backpulver natron speisestärke stärke brühe gemüsebrühe ahornsirup sirup'],
    ['Nudeln, Reis & Konserven', 'tomatenmark passiert dose kokosmilch nudel pasta spaghetti rigatoni penne tagliatelle fusilli lasagne gnocchi reis risotto linsen bohnen kichererbsen couscous bulgur quinoa polenta mais oliven kapern pesto'],
    ['Kühlregal', 'milch sahne butter joghurt quark käse parmesan pecorino mozzarella feta halloumi schmand crème creme frischkäse mascarpone ricotta ^ei$ ^eier eigelb eiweiß speck bacon schinken tofu hefe'],
    ['Fleisch & Fisch', 'hähnchen huhn hühnchen pute rind hack schwein wurst lachs fisch garnele thunfisch fleisch filet steak chorizo salami lamm'],
    ['Brot & Backen', 'mehl brot brötchen toast haferflocken kakao schokolade mandel nuss nüsse rosinen sesam'],
    ['Obst & Gemüse', 'zwiebel schalotte knoblauch tomate kartoffel möhre karotte paprika zucchini kürbis spinat salat gurke lauch porree sellerie ingwer chili zitrone limette apfel äpfel banane beere pilz champignon brokkoli blumenkohl aubergine petersilie basilikum koriander schnittlauch dill minze rosmarin thymian avocado rucola kohl fenchel birne orange mango radieschen bete süßkartoffel kräuter erbsen salbei frühlingszwiebel']
  ].map(([name, words]) => [name, words.split(' ').map(w => w.startsWith('^') ? new RegExp('(^|[\\s-])' + norm(w.slice(1).replace(/\$$/, '')) + (w.endsWith('$') ? '($|\\s)' : '')) : norm(w))]);
  const ORDER = ['Obst & Gemüse', 'Brot & Backen', 'Kühlregal', 'Fleisch & Fisch', 'Nudeln, Reis & Konserven', 'Sonstiges', 'Gewürze & Vorrat'];
  function aisle(n) {
    const k = norm(baseName(n));
    for (const [name, ws] of AISLES) if (ws.some(w => typeof w === 'string' ? k.includes(w) : w.test(k))) return name;
    return 'Sonstiges';
  }
  const pantry = n => aisle(n) === 'Gewürze & Vorrat';

  // Einträge mit gleichem Namen zu einer Zeile zusammenfassen
  function merge(items) {
    const rows = new Map();
    for (const it of items) {
      const k = keyOf(it.n);
      if (!rows.has(k)) rows.set(k, { k, items: [], names: [] });
      const r = rows.get(k); r.items.push(it); r.names.push(baseName(it.n));
    }
    return [...rows.values()].map(r => {
      const sum = new Map(), text = [];
      for (const it of r.items) {
        const q = qty(it.a);
        if (q && !q.u && /zehe/i.test(it.n)) q.u = 'Zehe';
        if (q) sum.set(q.u, (sum.get(q.u) || 0) + q.v); else if (it.a) text.push(it.a);
      }
      const amount = [...[...sum].map(([u, v]) => fmtQty(v, u)), ...new Set(text)].join(' + ');
      let name = r.items.length === 1 ? String(r.items[0].n).trim() : r.names.sort((a, b) => a.length - b.length)[0];
      if (sum.has('Zehe')) name = name.replace(/(knoblauch)zehen?/i, '$1');
      const src = [...new Set(r.items.map(i => i.rt).filter(Boolean))];
      const extra = [...new Set(r.items.map(i => String(i.n).trim()).filter(n => n !== name))].slice(0, 2);
      const ai = aisle(name);
      return { ...r, name, amount, src, extra, aisle: ai === 'Obst & Gemüse' && sum.has('Dose') ? 'Nudeln, Reis & Konserven' : ai, done: r.items.every(i => i.done) };
    });
  }

  /* ---------- Daten, Abgleich, Offline-Warteschlange ---------- */
  let plan = store.get('nnz-plan', { shopping: [], week: {} });
  let queue = store.get('nnz-plan-q', []);
  let offline = false, flushing = false;
  const saveLocal = () => { store.set('nnz-plan', plan); store.set('nnz-plan-q', queue); };

  function applyLocal(op) {
    const b = op.b || {}, sh = plan.shopping;
    if (op.u === 'api/shopping') sh.push(...b.items.map(i => ({ done: false, at: Date.now(), ...i })));
    else if (op.u === 'api/shopping/bulk') {
      const ids = new Set(b.ids || []);
      if (b.remove === 'all') plan.shopping = [];
      else if (b.remove === 'done') plan.shopping = sh.filter(i => !i.done);
      else if (b.remove) plan.shopping = sh.filter(i => !ids.has(i.id));
      else for (const i of sh) if (ids.has(i.id)) i.done = !!b.done;
    } else if (op.u.startsWith('api/shopping/')) {
      const id = op.u.slice(13), i = sh.findIndex(x => x.id === id);
      if (i >= 0) { if (op.m === 'DELETE') sh.splice(i, 1); else Object.assign(sh[i], b); }
    } else if (op.u.startsWith('api/week/')) {
      const d = op.u.slice(9); if (Array.isArray(op.b) && op.b.length) plan.week[d] = op.b; else delete plan.week[d];
    }
  }
  async function send(m, u, b) {
    const op = { m, u, b };
    applyLocal(op); queue.push(op); saveLocal(); renderAll();
    await flush();
  }
  async function flush() {
    if (flushing) return; flushing = true;
    try {
      while (queue.length) {
        const op = queue[0];
        const r = await fetch(op.u, { method: op.m, headers: { 'Content-Type': 'application/json' }, body: op.b != null ? JSON.stringify(op.b) : undefined });
        if (!r.ok && (r.status >= 500 || r.status === 401)) throw new Error('http ' + r.status);
        queue.shift(); saveLocal();
      }
      flushing = false;
      await pull();
    } catch (_) { offline = true; renderAll(); }
    finally { flushing = false; }
  }
  async function pull() {
    if (queue.length) return flush();
    try {
      const r = await fetch('api/plan', { cache: 'no-store' });
      if (!r.ok) throw 0;
      const p = await r.json();
      plan = { shopping: p.shopping || [], week: p.week || {} };
      offline = false; saveLocal(); renderAll();
    } catch (_) { offline = true; renderAll(); }
  }
  let es;
  function live() {
    try { es = new EventSource('api/events'); es.addEventListener('plan', pull); es.addEventListener('open', () => { if (queue.length) flush(); }); } catch (_) {}
    setInterval(() => { if (queue.length || !es || es.readyState !== 1) pull(); }, 20000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) pull(); });
    addEventListener('online', () => pull());
  }

  /* ---------- Oberfläche ---------- */
  const css = `
.pl-badge{display:inline-flex;align-items:center;justify-content:center;min-width:24px;height:24px;border-radius:12px;background:#C9573A;color:#fff;font-size:13px;font-weight:700;padding:0 7px;margin-left:8px}
.pl-badge:empty{display:none}
.pl h2{font-size:clamp(28px,5vw,34px);margin:0 0 6px;padding-right:48px}
.pl-off{background:#F3DB8C;color:#2A2320;border-radius:10px;padding:8px 12px;font-size:14px;margin:8px 0}
.pl-add{display:flex;gap:8px;margin:14px 0 6px}.pl-add input{flex:1;height:48px;border:1.5px solid var(--line);background:var(--panel);border-radius:12px;padding:0 14px;font-size:16px}
.pl-sec{font:800 13px Inter,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:var(--mute);margin:20px 0 4px;display:flex;justify-content:space-between;align-items:center;gap:8px}
.pl-ul{list-style:none;margin:0;padding:0}
.pl-ul li{display:flex;align-items:center;gap:6px;border-bottom:1px solid var(--line)}
.pl-ul label{flex:1;display:flex;gap:14px;align-items:flex-start;padding:12px 0;cursor:pointer;line-height:1.35;font-size:18px}
.pl-ul input[type=checkbox]{width:28px;height:28px;flex:none;margin:0;accent-color:#2A2320}
.pl-ul b{font-weight:700;margin-right:.35em}
.pl-ul small{display:block;font-size:13px;color:var(--mute);margin-top:2px}
.pl-ul .done label{opacity:.5;text-decoration:line-through}
.pl-del{all:unset;cursor:pointer;width:40px;height:40px;display:inline-flex;align-items:center;justify-content:center;border-radius:10px;color:var(--mute);font-size:20px}
.pl-del:hover,.pl-del:focus-visible{background:var(--line);color:var(--ink)}
.pl-acts{display:flex;gap:8px;flex-wrap:wrap;margin-top:22px}
.pl-src{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0 0}
.pl-src .chip{height:34px;font-size:14px;padding:0 10px}
.pl-empty{color:var(--mute);padding:18px 0}
.pl-wk{display:flex;align-items:center;gap:8px;margin:12px 0 4px;flex-wrap:wrap}.pl-wk b{flex:1;text-align:center;font-size:17px}
.pl-wk .b{width:48px;padding:0}
.pl-days{list-style:none;margin:8px 0 0;padding:0}
.pl-day{display:grid;grid-template-columns:76px 1fr;gap:10px;padding:10px 0;border-bottom:1px solid var(--line);align-items:start}
.pl-day.today{background:linear-gradient(90deg,var(--band),transparent 70%);border-radius:10px;padding-left:8px;margin-left:-8px}
.pl-day.past{opacity:.55}
.pl-dn{font-weight:800;font-family:"Bricolage Grotesque",Inter,sans-serif;font-size:19px;line-height:1.1}.pl-dn small{display:block;font:500 13px Inter,sans-serif;color:var(--mute)}
.pl-es{display:flex;flex-direction:column;gap:6px}
.pl-e{display:flex;align-items:center;gap:6px;background:var(--panel);border:1.5px solid var(--line);border-left:8px solid var(--c,var(--line));border-radius:10px;padding:4px 4px 4px 10px;min-height:48px}
.pl-e .t{all:unset;cursor:pointer;flex:1;font-weight:600;line-height:1.3;padding:6px 0}
.pl-e .t small{display:block;font-weight:500;font-size:13px;color:var(--mute)}
.pl-e .pp{all:unset;cursor:pointer;width:32px;height:36px;text-align:center;font-weight:700;border-radius:8px}
.pl-e .pp:hover,.pl-e .pp:focus-visible{background:var(--line)}
.pl-e output{font-size:13px;min-width:3.2em;text-align:center;color:var(--mute)}
.pl-plus{all:unset;cursor:pointer;align-self:flex-start;font-size:15px;font-weight:600;color:var(--mute);padding:8px 2px;min-height:28px}
.pl-plus:hover,.pl-plus:focus-visible{color:var(--ink);text-decoration:underline}
.pl-find{width:100%;height:48px;border:1.5px solid var(--line);background:var(--panel);border-radius:12px;padding:0 14px;font-size:16px;margin:12px 0 8px}
.pl-rl{list-style:none;margin:0;padding:0;max-height:min(52vh,460px);overflow:auto}
.pl-rl button{all:unset;box-sizing:border-box;cursor:pointer;display:flex;gap:10px;align-items:center;width:100%;padding:10px 8px;border-bottom:1px solid var(--line);border-radius:8px}
.pl-rl button:hover,.pl-rl button:focus-visible{background:var(--line)}
.pl-rl i{width:14px;height:34px;border-radius:4px;flex:none;background:var(--c)}
.pl-rl small{color:var(--mute);font-size:13px;display:block}
.pl-dchips{display:flex;gap:8px;flex-wrap:wrap;margin:14px 0}
.pl-dchips .chip{height:48px;font-size:16px}
.pl-pk h3{font-size:20px;margin:18px 0 4px}
.pl-pk .hint{font-size:12px;font-weight:600;color:var(--mute);margin-left:6px}
.pl-txt{display:flex;gap:8px;margin-top:12px}.pl-txt input{flex:1;height:48px;border:1.5px solid var(--line);background:var(--panel);border-radius:12px;padding:0 14px;font-size:16px}
@media(max-width:600px){.pl-day{grid-template-columns:58px 1fr}.pl-ul label{font-size:17px}}
`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const sheet = (id, label) => {
    const o = document.createElement('div');
    o.className = 'ov'; o.id = id; o.hidden = true;
    o.innerHTML = `<div class="sheet narrow pl" role="dialog" aria-modal="true" aria-label="${label}"><button class="x" type="button" data-close aria-label="Schließen">×</button><div class="pl-in"></div></div>`;
    o.addEventListener('click', e => { if (e.target === o || e.target.closest('[data-close]')) o.hidden = true; });
    document.body.appendChild(o);
    return o;
  };
  let ovShop, ovWeek, ovAdd, ovPick;
  const inner = o => o.querySelector('.pl-in');
  const offNote = () => offline || queue.length ? `<p class="pl-off" role="status">${queue.length ? `Keine Verbindung zum Server. ${queue.length} Änderung${queue.length > 1 ? 'en werden' : ' wird'} gesendet, sobald sie wieder da ist.` : 'Keine Verbindung zum Server. Du siehst den zuletzt geladenen Stand.'}</p>` : '';

  /* ---------- Einkaufsliste ---------- */
  function openCount() { return merge(plan.shopping.filter(i => !i.done)).length; }
  function badge() { const n = openCount(); document.querySelectorAll('[data-pl-badge]').forEach(b => b.textContent = n || ''); }
  function rowHTML(r) {
    const ids = r.items.map(i => i.id).join(' ');
    const sub = [r.extra.length ? r.extra.join(' · ') : '', r.src.length ? 'für ' + r.src.join(', ') : ''].filter(Boolean).join(' · ');
    return `<li class="${r.done ? 'done' : ''}"><label><input type="checkbox" data-ids="${esc(ids)}" ${r.done ? 'checked' : ''}><span>${r.amount ? `<b>${esc(r.amount)}</b>` : ''}${esc(r.name)}${sub ? `<small>${esc(sub)}</small>` : ''}</span></label><button class="pl-del" type="button" data-rm="${esc(ids)}" aria-label="${esc(r.name)} entfernen">×</button></li>`;
  }
  function renderShop() {
    if (!ovShop || ovShop.hidden) return;
    const open = merge(plan.shopping.filter(i => !i.done)), done = merge(plan.shopping.filter(i => i.done));
    const groups = new Map(); for (const r of open) { if (!groups.has(r.aisle)) groups.set(r.aisle, []); groups.get(r.aisle).push(r); }
    const srcs = new Map(); for (const i of plan.shopping) if (i.rid || i.rt) srcs.set(i.rid || i.rt, i.rt || 'Rezept');
    const focused = document.activeElement?.id === 'plNew', val = $('#plNew')?.value || '';
    inner(ovShop).innerHTML = `<h2 id="plShopT">Einkaufsliste</h2>
      <p style="margin:0;color:var(--mute)">${open.length ? `${open.length} Sache${open.length > 1 ? 'n' : ''} noch zu holen` : 'Alles erledigt.'} · für alle in der Familie gleich</p>${offNote()}
      <form class="pl-add" id="plAddF"><input id="plNew" placeholder="Was fehlt noch? z. B. 1 l Milch" aria-label="Neuer Eintrag" autocomplete="off" enterkeyhint="done"><button class="b" type="submit">Dazu</button></form>
      ${!plan.shopping.length ? '<p class="pl-empty">Die Liste ist leer. Öffne ein Rezept und tippe auf „Auf die Einkaufsliste“, oder hol dir im Wochenplan alle Zutaten der Woche.</p>' : ''}
      ${ORDER.filter(a => groups.has(a)).map(a => `<p class="pl-sec">${esc(a === 'Gewürze & Vorrat' ? 'Vorrat prüfen' : a)}</p><ul class="pl-ul">${groups.get(a).sort((x, y) => x.name.localeCompare(y.name, 'de')).map(rowHTML).join('')}</ul>`).join('')}
      ${done.length ? `<p class="pl-sec"><span>Im Wagen (${done.length})</span><button class="b o s" type="button" data-a="rmdone">Entfernen</button></p><ul class="pl-ul">${done.map(rowHTML).join('')}</ul>` : ''}
      ${srcs.size ? `<p class="pl-sec">Aus Rezepten</p><div class="pl-src">${[...srcs].map(([k, t]) => `<button class="chip" type="button" data-rmsrc="${esc(k)}" aria-label="Zutaten von ${esc(t)} entfernen">${esc(t)} ×</button>`).join('')}</div>` : ''}
      ${plan.shopping.length ? `<div class="pl-acts"><button class="b o s" type="button" data-a="copy">Als Text kopieren</button><button class="b o s" type="button" data-a="clear">Liste leeren</button></div><div class="confirm" id="plClr" hidden style="margin-top:10px">Wirklich alles von der Liste nehmen?<button class="b s" type="button" data-a="clearyes">Ja, leeren</button><button class="b o s" type="button" data-a="clearno">Abbrechen</button></div>` : ''}`;
    if (focused) { const i = $('#plNew'); i.value = val; i.focus(); }
  }
  function parseLine(t) {
    t = t.trim(); if (!t) return null;
    const m = /^((?:ca\.\s*)?[\d½¼¾⅓⅔.,/–-]+\s*(?:[A-Za-zÄÖÜäöüß.]{1,10}\b\.?)?)\s+(.+)$/.exec(t);
    if (m && qty(m[1])) return { a: m[1].trim(), n: m[2].trim() };
    const m2 = /^(\d+(?:[.,]\d+)?)\s*(.+)$/.exec(t);
    if (m2) return { a: m2[1], n: m2[2] };
    return { a: '', n: t };
  }
  function shopText() {
    const open = merge(plan.shopping.filter(i => !i.done));
    const groups = new Map(); for (const r of open) { if (!groups.has(r.aisle)) groups.set(r.aisle, []); groups.get(r.aisle).push(r); }
    return 'Einkaufsliste\n' + ORDER.filter(a => groups.has(a)).map(a => `\n${a}\n` + groups.get(a).map(r => `☐ ${r.amount ? r.amount + ' ' : ''}${r.name}`).join('\n')).join('\n');
  }
  async function copyText(t) {
    try { if (navigator.clipboard && isSecureContext) { await navigator.clipboard.writeText(t); return true; } } catch (_) {}
    const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (_) {} ta.remove(); return ok;
  }
  function shopClick(e) {
    const t = e.target;
    if (t.matches('input[type=checkbox][data-ids]')) { send('POST', 'api/shopping/bulk', { ids: t.dataset.ids.split(' '), done: t.checked }); return; }
    const rm = t.closest('[data-rm]'); if (rm) { send('POST', 'api/shopping/bulk', { ids: rm.dataset.rm.split(' '), remove: true }); return; }
    const rs = t.closest('[data-rmsrc]'); if (rs) { const k = rs.dataset.rmsrc; send('POST', 'api/shopping/bulk', { ids: plan.shopping.filter(i => (i.rid || i.rt) === k).map(i => i.id), remove: true }); return; }
    const a = t.closest('[data-a]')?.dataset.a;
    if (a === 'rmdone') send('POST', 'api/shopping/bulk', { remove: 'done' });
    if (a === 'clear') $('#plClr').hidden = false;
    if (a === 'clearno') $('#plClr').hidden = true;
    if (a === 'clearyes') send('POST', 'api/shopping/bulk', { remove: 'all' });
    if (a === 'copy') copyText(shopText()).then(ok => toast(ok ? 'Liste kopiert. In eine Nachricht einfügen und los.' : 'Kopieren ging nicht.'));
  }
  function openShop() {
    ovShop.hidden = false; renderShop(); pull();
  }

  /* Zutaten auswählen, bevor sie auf die Liste kommen */
  let pickData = [];
  function pickFor(list) {
    // list: [{r (umgerechnet), por, entry?}]
    const onList = new Set(plan.shopping.filter(i => !i.done).map(i => keyOf(i.n)));
    pickData = list.map(({ r, entry }) => ({ r, entry, items: (r.ingredients || []).filter(i => !isHead(i) && String(i.n || '').trim()).flatMap(split).filter(i => !isWater(i.n)) }));
    const total = pickData.reduce((s, x) => s + x.items.length, 0);
    if (!total) { toast('Keine Zutaten gefunden.'); return; }
    inner(ovPick).innerHTML = `<h2>Auf die Einkaufsliste</h2><p style="margin:0;color:var(--mute)">Was ihr schon im Haus habt, einfach abwählen. Gewürze und Vorrat sind schon abgewählt.</p>
      <div class="pl-pk">${pickData.map((g, gi) => `<h3>${esc(g.r.title)}${g.r.servings ? ` <span class="hint">${esc(g.r.servings)}</span>` : ''}</h3><ul class="pl-ul">${g.items.map((i, k) => `<li><label><input type="checkbox" data-g="${gi}" data-k="${k}" ${pantry(i.n) ? '' : 'checked'}><span>${i.a ? `<b>${esc(i.a)}</b>` : ''}${esc(i.n)}${onList.has(keyOf(i.n)) ? '<span class="hint">steht schon drauf</span>' : ''}</span></label></li>`).join('')}</ul>`).join('')}</div>
      <div class="pl-acts"><button class="b" type="button" data-a="pickgo">Hinzufügen</button><button class="b o" type="button" data-a="pickall">Alle</button><button class="b o" type="button" data-a="picknone">Keine</button></div>`;
    pickCount(); ovPick.hidden = false;
  }
  function pickCount() { const n = ovPick.querySelectorAll('input[data-g]:checked').length; const b = ovPick.querySelector('[data-a=pickgo]'); if (b) { b.textContent = n ? `${n} hinzufügen` : 'Nichts ausgewählt'; b.disabled = !n; } }
  async function pickGo() {
    const by = App().me?.() || '', items = [];
    ovPick.querySelectorAll('input[data-g]:checked').forEach(c => { const g = pickData[+c.dataset.g], i = g.items[+c.dataset.k]; items.push({ id: uid(), n: i.n, a: i.a || '', rid: g.r.id || null, rt: g.r.title, by }); });
    ovPick.hidden = true;
    if (!items.length) return;
    await send('POST', 'api/shopping', { items, by });
    // Wochenplan-Einträge als „auf der Liste“ markieren
    const days = new Map();
    for (const g of pickData) if (g.entry) { const d = g.entry.day; if (!days.has(d)) days.set(d, (plan.week[d] || []).map(e => ({ ...e }))); const e = days.get(d).find(x => x.id === g.entry.id); if (e) e.shop = true; }
    for (const [d, list] of days) await send('PUT', 'api/week/' + d, list);
    toast(`${items.length} Zutat${items.length > 1 ? 'en' : ''} auf der Einkaufsliste.`);
  }

  /* ---------- Wochenplan ---------- */
  const DAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  const DAYL = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const monday = d => addDays(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -((d.getDay() + 6) % 7));
  const today = () => ymd(new Date());
  let weekOff = 0;
  const weekDays = () => { const m = addDays(monday(new Date()), weekOff * 7); return Array.from({ length: 7 }, (_, i) => ymd(addDays(m, i))); };
  const dm = s => { const d = parse(s); return `${d.getDate()}.${d.getMonth() + 1}.`; };
  const MAINS_OFF = ['Dessert', 'Gebäck', 'Getränk', 'Saucen & Extras', 'Beilage', 'Snack', 'Frühstück', 'Vorspeise'];
  function entryRecipe(e) {
    const r = e.rid ? App().byId?.(e.rid) : null;
    if (!r) return null;
    return e.por ? window.NNZScale.scaleRecipe(r, e.por) : r;
  }
  function entryHTML(e, d) {
    const r = e.rid ? App().byId?.(e.rid) : null;
    if (e.rid && !r) return `<div class="pl-e"><span class="t">Rezept gelöscht</span><button class="pl-del" type="button" data-wrm="${esc(e.id)}" data-d="${d}" aria-label="Entfernen">×</button></div>`;
    const c = r ? (App().col?.(r) || ['#ddd'])[0] : 'var(--line)';
    const b = r ? window.NNZScale.base(r.servings) : 0, por = e.por || b;
    const sub = [r?.minutes ? 'ca. ' + r.minutes + ' Min.' : '', r?.doughMinutes ? 'Teig vorher ansetzen' : '', e.shop ? '✓ auf der Liste' : '', e.by].filter(Boolean).join(' · ');
    return `<div class="pl-e" style="--c:${c}"><button class="t" type="button" ${r ? `data-wopen="${esc(r.id)}"` : 'disabled'}>${esc(r ? r.title : e.txt)}${sub ? `<small>${esc(sub)}</small>` : ''}</button>
      ${r && b ? `<button class="pp" type="button" data-wp="-1" data-e="${esc(e.id)}" data-d="${d}" aria-label="Weniger Portionen">−</button><output aria-label="Portionen">${String(por).replace('.', ',')} P.</output><button class="pp" type="button" data-wp="1" data-e="${esc(e.id)}" data-d="${d}" aria-label="Mehr Portionen">+</button>` : ''}
      ${r?.doughMinutes && d >= today() && window.NNZTeig ? `<button class="pl-del" type="button" data-wteig="${esc(e.id)}" data-d="${d}" aria-label="Teig-Erinnerung" title="Teig-Erinnerung">⏰</button>` : ''}
      <button class="pl-del" type="button" data-wrm="${esc(e.id)}" data-d="${d}" aria-label="Entfernen">×</button></div>`;
  }
  function renderWeek() {
    if (!ovWeek || ovWeek.hidden) return;
    const days = weekDays(), t = today(), canW = App().canWrite?.() !== false;
    const label = weekOff === 0 ? 'Diese Woche' : weekOff === 1 ? 'Nächste Woche' : weekOff === -1 ? 'Letzte Woche' : `${dm(days[0])} – ${dm(days[6])}`;
    const toShop = days.filter(d => d >= t).flatMap(d => (plan.week[d] || []).filter(e => e.rid && !e.shop && App().byId?.(e.rid)));
    inner(ovWeek).innerHTML = `<h2>Wochenplan</h2><p style="margin:0;color:var(--mute)">Für alle in der Familie gleich. Tippe auf ein Gericht, um das Rezept zu öffnen.</p>${offNote()}
      <div class="pl-wk"><button class="b o" type="button" data-wk="-1" aria-label="Woche zurück">‹</button><b>${label} <small style="font-weight:500;color:var(--mute)">${dm(days[0])} – ${dm(days[6])}</small></b><button class="b o" type="button" data-wk="1" aria-label="Woche vor">›</button></div>
      <ul class="pl-days">${days.map(d => { const dd = parse(d), es = plan.week[d] || []; return `<li class="pl-day${d === t ? ' today' : ''}${d < t ? ' past' : ''}"><div class="pl-dn">${DAYS[dd.getDay()]}<small>${d === t ? 'heute' : dm(d)}</small></div><div class="pl-es">${es.map(e => entryHTML(e, d)).join('')}${canW ? `<button class="pl-plus" type="button" data-wadd="${d}">+ Gericht</button>` : ''}</div></li>`; }).join('')}</ul>
      ${canW ? `<div class="pl-acts"><button class="b" type="button" data-a="fill">Freie Tage füllen</button><button class="b o" type="button" data-a="wshop" ${toShop.length ? '' : 'disabled'}>Zutaten auf die Einkaufsliste${toShop.length ? ` (${toShop.length})` : ''}</button></div>
      <p class="note">„Freie Tage füllen“ schlägt für jeden leeren Tag ab heute ein Hauptgericht vor und bevorzugt, was ihr mögt und länger nicht gekocht habt.</p>` : ''}`;
  }
  const setDay = (d, list) => send('PUT', 'api/week/' + d, list);
  function addToDay(d, e) {
    const list = (plan.week[d] || []).map(x => ({ ...x }));
    list.push({ id: uid(), by: App().me?.() || '', ...e });
    return setDay(d, list);
  }
  function suggest(exclude) {
    const all = App().recipes?.() || [];
    let pool = all.filter(r => !exclude.has(r.id) && !MAINS_OFF.includes(r.category));
    if (!pool.length) pool = all.filter(r => !exclude.has(r.id));
    if (!pool.length) pool = all;
    if (!pool.length) return null;
    return pool.map(r => ({ r, s: App().score?.(r) ?? Math.random() })).sort((a, b) => b.s - a.s)[0].r;
  }
  async function fill() {
    const days = weekDays().filter(d => d >= today() && !(plan.week[d] || []).length);
    if (!days.length) { toast('Alle Tage ab heute sind schon verplant.'); return; }
    const used = new Set(weekDays().flatMap(d => (plan.week[d] || []).map(e => e.rid)).filter(Boolean));
    let n = 0;
    for (const d of days) { const r = suggest(used); if (!r) break; used.add(r.id); await addToDay(d, { rid: r.id }); n++; }
    toast(n ? `${n} Tag${n > 1 ? 'e' : ''} gefüllt. Gefällt etwas nicht? × und neu wählen.` : 'Noch keine Rezepte im Buch.');
  }
  function weekClick(e) {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.wk) { weekOff += +t.dataset.wk; renderWeek(); return; }
    if (t.dataset.wopen) { ovWeek.hidden = true; App().open?.(t.dataset.wopen); return; }
    if (t.dataset.wrm) { const d = t.dataset.d; setDay(d, (plan.week[d] || []).filter(x => x.id !== t.dataset.wrm)); return; }
    if (t.dataset.wp) {
      const d = t.dataset.d, list = (plan.week[d] || []).map(x => ({ ...x })), en = list.find(x => x.id === t.dataset.e), r = App().byId?.(en?.rid);
      if (!en || !r) return; const b = window.NNZScale.base(r.servings), step = b <= 2 ? .5 : 1;
      const v = Math.max(step, Math.min(99, (en.por || b) + step * +t.dataset.wp)); en.por = v === b ? null : v; en.shop = false;
      setDay(d, list); return;
    }
    if (t.dataset.wadd) { chooseRecipe(t.dataset.wadd); return; }
    if (t.dataset.wteig) { const en = (plan.week[t.dataset.d] || []).find(x => x.id === t.dataset.wteig), r = en && entryRecipe(en); if (r) window.NNZTeig?.open(r, { date: t.dataset.d }); return; }
    const a = t.dataset.a;
    if (a === 'fill') fill();
    if (a === 'wshop') {
      const list = weekDays().filter(d => d >= today()).flatMap(d => (plan.week[d] || []).filter(x => x.rid && !x.shop).map(x => ({ x, d }))).map(({ x, d }) => ({ r: entryRecipe(x), entry: { ...x, day: d } })).filter(g => g.r);
      pickFor(list);
    }
  }
  function openWeek() { weekOff = 0; ovWeek.hidden = false; renderWeek(); pull(); }

  /* Gericht für einen Tag wählen */
  let addDay = null;
  function chooseRecipe(d) {
    addDay = d; const dd = parse(d);
    inner(ovAdd).innerHTML = `<h2>${DAYL[dd.getDay()]}, ${dm(d)}</h2>
      <div class="pl-acts" style="margin-top:8px"><button class="b" type="button" data-a="sug">Zilla schlägt was vor</button></div>
      <input class="pl-find" id="plFind" type="search" placeholder="Rezept suchen …" aria-label="Rezept suchen" autocomplete="off">
      <ul class="pl-rl" id="plRl"></ul>
      <form class="pl-txt" id="plTxtF"><input id="plTxt" placeholder="Oder einfach Text: Reste, Essen gehen …" aria-label="Freier Eintrag" maxlength="120"><button class="b o" type="submit">Eintragen</button></form>`;
    listRecipes(''); ovAdd.hidden = false; setTimeout(() => $('#plFind')?.focus(), 0);
  }
  function listRecipes(q) {
    const words = norm(q).split(/\s+/).filter(Boolean);
    const all = (App().recipes?.() || []).filter(r => { const h = norm([r.title, r.category, r.mainIngredient, (r.tags || []).join(' ')].join(' ')); return words.every(w => h.includes(w)); })
      .sort((a, b) => String(a.title).localeCompare(String(b.title), 'de')).slice(0, 80);
    $('#plRl').innerHTML = all.map(r => `<li><button type="button" data-rid="${esc(r.id)}" style="--c:${(App().col?.(r) || ['#ddd'])[0]}"><i></i><span>${esc(r.title)}<small>${esc([r.category, r.minutes ? 'ca. ' + r.minutes + ' Min.' : ''].filter(Boolean).join(' · '))}</small></span></button></li>`).join('') || '<li class="pl-empty">Nichts gefunden.</li>';
  }
  function addClick(e) {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.rid) { ovAdd.hidden = true; addToDay(addDay, { rid: t.dataset.rid }); return; }
    if (t.dataset.a === 'sug') {
      const used = new Set(weekDays().flatMap(d => (plan.week[d] || []).map(x => x.rid)).filter(Boolean));
      const r = suggest(used); if (!r) { toast('Noch keine Rezepte im Buch.'); return; }
      ovAdd.hidden = true; addToDay(addDay, { rid: r.id }); toast(`Vorschlag: ${r.title}`);
    }
    if (t.dataset.pday) { ovAdd.hidden = true; const { rid, por } = pendingPlan; addToDay(t.dataset.pday, { rid, por: por || null }).then(() => toast(`Für ${t.dataset.lbl} eingeplant.`)); }
  }

  /* Rezept auf einen Tag legen (aus Rezept oder Vorschlag) */
  let pendingPlan = null;
  function planRecipe(r, por) {
    if (!r?.id) return;
    pendingPlan = { rid: r.id, por: por || null };
    const t = new Date();
    const chips = Array.from({ length: 14 }, (_, i) => { const d = addDays(t, i), k = ymd(d), n = (plan.week[k] || []).length; const lbl = i === 0 ? 'Heute' : i === 1 ? 'Morgen' : `${DAYS[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.`; return `<button class="chip" type="button" data-pday="${k}" data-lbl="${esc(lbl)}">${esc(lbl)}${n ? ` · ${n} geplant` : ''}</button>`; }).join('');
    inner(ovAdd).innerHTML = `<h2>${esc(r.title)}</h2><p style="margin:0">An welchem Tag gibt es das?</p><div class="pl-dchips">${chips}</div>`;
    ovAdd.hidden = false;
  }

  function renderAll() { badge(); renderShop(); renderWeek(); }

  function init() {
    ovShop = sheet('ovShop', 'Einkaufsliste'); ovWeek = sheet('ovWeek', 'Wochenplan'); ovAdd = sheet('ovPlanAdd', 'Gericht wählen'); ovPick = sheet('ovPick', 'Zutaten auswählen');
    ovShop.addEventListener('change', e => { if (e.target.matches('input[type=checkbox][data-ids]')) shopClick(e); });
    ovShop.addEventListener('click', e => { if (!e.target.matches('input')) shopClick(e); });
    ovShop.addEventListener('submit', e => {
      e.preventDefault(); const inp = $('#plNew'); const it = parseLine(inp.value); if (!it) return;
      inp.value = ''; send('POST', 'api/shopping', { items: [{ id: uid(), ...it, by: App().me?.() || '' }] });
    });
    ovWeek.addEventListener('click', weekClick);
    ovAdd.addEventListener('click', addClick);
    ovAdd.addEventListener('input', e => { if (e.target.id === 'plFind') listRecipes(e.target.value); });
    ovAdd.addEventListener('submit', e => { e.preventDefault(); const v = $('#plTxt').value.trim(); if (!v) return; ovAdd.hidden = true; addToDay(addDay, { txt: v }); });
    ovPick.addEventListener('change', pickCount);
    ovPick.addEventListener('click', e => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'pickgo') pickGo();
      if (a === 'pickall' || a === 'picknone') { ovPick.querySelectorAll('input[data-g]').forEach(c => c.checked = a === 'pickall'); pickCount(); }
    });
    document.querySelectorAll('[data-open-shop]').forEach(b => b.addEventListener('click', openShop));
    document.querySelectorAll('[data-open-week]').forEach(b => b.addEventListener('click', openWeek));
    badge(); live(); pull();
  }

  window.NNZPlan = {
    addRecipe: (r, entry) => pickFor([{ r, entry }]),
    planRecipe, openShop, openWeek,
    // Für Tests und die Demo
    _merge: merge, _qty: qty, _aisle: aisle, _parseLine: parseLine
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
