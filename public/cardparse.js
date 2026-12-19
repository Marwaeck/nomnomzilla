// NomNomZilla – Rezeptkarten-PDFs ohne Claude einlesen.
// 1. PDFs aus dem eigenen Export tragen die Rezeptdaten als JSON in den Metadaten (exakt).
// 2. PDFs im selben Kartenlayout, aber ohne diese Daten (z. B. als HTML im Browser gedruckt),
//    werden anhand der Textpositionen gelesen: Kopf, Menge/Zeit/Kochgeschirr, Zutaten, Tipp, Zubereitung.
// Läuft im Browser (window.NNZCard) und in Node (module.exports) für Tests.
(function (g) {
  'use strict';
  const TAG = 'nnz1:';
  const FIELDS = ['title', 'subtitle', 'category', 'special', 'cuisine', 'diet', 'mainIngredient', 'minutes', 'doughMinutes', 'hydration', 'difficulty', 'season', 'servings', 'cookware', 'tags', 'ingredients', 'steps', 'tip', 'color', 'icon', 'ratings', 'origPage'];

  // ---------- Metadaten ----------
  const b64enc = s => { const b = new TextEncoder().encode(s); let t = ''; for (let i = 0; i < b.length; i += 0x8000) t += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(t); };
  const b64dec = s => new TextDecoder().decode(Uint8Array.from(atob(s), c => c.charCodeAt(0)));
  function pack(list) {
    const slim = list.map(r => { const o = {}; for (const k of FIELDS) if (r[k] != null && r[k] !== '') o[k] = r[k]; return o; });
    return 'NomNomZilla ' + TAG + b64enc(JSON.stringify({ v: 1, recipes: slim }));
  }
  function unpack(keywords) {
    const i = String(keywords || '').indexOf(TAG);
    if (i < 0) return null;
    try {
      const o = JSON.parse(b64dec(String(keywords).slice(i + TAG.length).trim()));
      return Array.isArray(o?.recipes) ? o.recipes.filter(r => r && typeof r === 'object' && r.title) : null;
    } catch (_) { return null; }
  }

  const PUA = { '\uE081': '(', '\uE082': ')', '\uE089': '–', '\uE09F': '×' };
  // ---------- Text mit Positionen aus einer pdf.js-Seite ----------
  async function pageItems(page) {
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const bold = {};
    try {
      await page.getOperatorList();
      for (const it of tc.items) {
        if (it.fontName in bold) continue;
        let name = '';
        try { if (page.commonObjs.has(it.fontName)) name = page.commonObjs.get(it.fontName)?.name || ''; } catch (_) {}
        bold[it.fontName] = /Bold|Black|Heavy/i.test(name) && !/SemiBold|DemiBold/i.test(name);
      }
    } catch (_) {}
    const items = [];
    for (const it of tc.items) {
      const h = Math.hypot(it.transform[2], it.transform[3]) || it.height;
      if (!h) continue;
      let s = it.str;
      // Zeichen ohne Unicode-Zuordnung landen im Private-Use-Bereich. In Chrome-PDFs mit der
      // Schrift Inter sind das immer dieselben: ( ) – ×. Unbekannte einzelne mit Strichbreite → „–“.
      s = s.replace(/[\uE000-\uF8FF]/g, c => PUA[c] ?? (it.width > h * 0.3 && it.width < h * 0.6 && s.length === 1 ? '–' : '')).replace(/\u00AD/g, '');
      if (!s.trim()) {
        // breites Leerzeichen = Wortgrenze in gesperrter Schrift
        if (items.length && it.width > h * 0.45) items[items.length - 1].ws = true;
        continue;
      }
      items.push({ s, x: it.transform[4], y: vp.height - it.transform[5], w: it.width, h, b: !!bold[it.fontName] });
    }
    return { items, width: vp.width, height: vp.height };
  }

  // ---------- Hilfen ----------
  const squash = s => s.replace(/\s+/g, '').toUpperCase();
  function lines(items, spaced) {
    const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
    const out = [];
    for (const it of sorted) {
      const l = out.find(l => Math.abs(l.y - it.y) < Math.min(l.h, it.h) * 0.45);
      if (l) { l.items.push(it); l.h = Math.max(l.h, it.h); } else out.push({ y: it.y, h: it.h, items: [it] });
    }
    for (const l of out) {
      l.items.sort((a, b) => a.x - b.x);
      l.x = l.items[0].x;
      l.segs = [];
      let prev = null;
      for (const it of l.items) {
        let s = spaced && /^\S( \S)+ ?$/.test(it.s) ? it.s.replace(/ /g, '') : it.s;
        if (prev) {
          const gap = it.x - (prev.x + prev.w);
          if (gap > it.h * (spaced ? 0.4 : 0.15) && !/\s$/.test(prev.s) && !/^\s/.test(s)) s = ' ' + s;
        }
        l.segs.push({ s, b: it.b });
        prev = it;
      }
      l.text = l.segs.map(x => x.s).join('').replace(/\s+/g, ' ').trim();
      // Abschnitte einer Zeile, getrennt durch große Lücken (Spalten)
      l.runs = [];
      l.items.forEach((it, i) => {
        const r = l.runs[l.runs.length - 1];
        if (r && it.x - r.x2 < it.h * 0.9) { r.items.push(it); r.segs.push(l.segs[i]); r.x2 = Math.max(r.x2, it.x + it.w); }
        else l.runs.push({ x: it.x, y: l.y, h: it.h, x2: it.x + it.w, items: [it], segs: [{ ...l.segs[i], s: l.segs[i].s.replace(/^\s+/, '') }] });
      });
      for (const r of l.runs) r.text = r.segs.map(x => x.s).join('').replace(/\s+/g, ' ').trim();
    }
    return out.sort((a, b) => a.y - b.y);
  }
  // Zeilen zu Fließtext verbinden, Trennstrich am Zeilenende („Bacon-“ + „One“) ohne Leerzeichen
  function joinSegs(ls) {
    const segs = [];
    ls.forEach((l, i) => {
      if (i && segs.length) {
        const last = segs[segs.length - 1];
        if (!/\p{L}-$/u.test(last.s.trimEnd())) segs.push({ s: ' ', b: false });
        else last.s = last.s.trimEnd();
      }
      segs.push(...l.segs.map(x => ({ ...x })));
    });
    return segs;
  }
  const plain = segs => segs.map(x => x.s).join('').replace(/\s+/g, ' ').trim();
  function marked(segs) {
    let out = '', open = false;
    for (const { s, b } of segs) {
      if (b && !open) { const m = s.match(/^\s*/)[0]; out += m + '**' + s.slice(m.length); open = true; }
      else if (!b && open) { const m = s.match(/^\s*/)[0]; out = out.replace(/\s+$/, x => { open = false; return '**' + x; }); if (open) { out += '**'; open = false; } out += s; }
      else out += s;
    }
    if (open) out = out.replace(/\s*$/, '**');
    return out.replace(/\*\*\s*\*\*/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const titleCase = s => s.toLowerCase().replace(/(^|[\s\-/])(\p{L})/gu, (m, a, c) => a + c.toUpperCase());

  // ---------- Kartenlayout lesen ----------
  const UPPER = t => /\p{Lu}/u.test(t) && !/\p{Ll}/u.test(t);
  const CAT_ALIAS = { SUPPEN: 'Suppe', EINTOPF: 'Suppe', KUCHEN: 'Gebäck', TORTE: 'Gebäck', TORTEN: 'Gebäck', BROT: 'Gebäck', BACKEN: 'Gebäck', PIZZEN: 'Pizza', PINSA: 'Pizza', FLEISCH: 'Hauptgericht', FISCH: 'Hauptgericht', NUDELN: 'Pasta', SALATE: 'Salat', DESSERTS: 'Dessert', NACHTISCH: 'Dessert', DOLCI: 'Dessert', DOLCE: 'Dessert', NASCHEN: 'Snack', GETRÄNKE: 'Getränk', DRINKS: 'Getränk', BEILAGEN: 'Beilage', SNACKS: 'Snack', VORSPEISEN: 'Vorspeise' };
  // Minuten aus „1 Std. 10 Min.“, „30 Minuten“, „10–15 Min.“ (untere Grenze), „bis 22 Std.“
  function toMinutes(v) {
    v = String(v || '').replace(/(\d)\s*[–-]\s*\d+/g, '$1');
    const d = v.match(/(\d+(?:[.,]\d+)?)\s*Tag/i), h = v.match(/(\d+(?:[.,]\d+)?)\s*(?:Std|Stunde|h\b)/i), m = v.match(/(\d+)\s*(?:Min|m\b)/i);
    const num = x => parseFloat(x[1].replace(',', '.'));
    return d || h || m ? Math.round((d ? num(d) * 1440 : 0) + (h ? num(h) * 60 : 0) + (m ? +m[1] : 0)) : null;
  }
  function labelText(line) {
    if (line.items.length >= 4) {
      // Gesperrte Schrift als Einzelstücke: Wortgrenzen stecken in breiten Leerzeichen
      return line.items.map(it => it.s.replace(/ /g, '') + (it.ws ? ' ' : '')).join('').replace(/\s*·\s*/g, ' · ').trim();
    }
    return line.text;
  }
  function parseLabel(label, CATS, knownTags) {
    // Gesperrte Schrift kommt je nach PDF-Erzeuger als „K I N D E R“ heraus: Leerzeichen dann entfernen
    // und über bekannte Kategorien/Stichworte die richtige Schreibweise (mit Leerzeichen) zurückholen.
    const known = [...CATS, ...knownTags];
    const parts = label.split('·').map(p => {
      const tok = p.trim().split(/\s+/).filter(Boolean);
      const spaced = tok.length > 2 && tok.filter(t => t.length <= 2).length >= tok.length * 0.7;
      const txt = spaced ? tok.join('') : tok.join(' ');
      return known.find(k => squash(k) === squash(txt)) || titleCase(txt);
    }).filter(Boolean).slice(1);
    // „Maya-Special“, „Maya Spezial“, „Marias Küche“ … auf der Karte zurück ins Feld special
    let special = '';
    const si = parts.findIndex(p => /^(MAYA|MARIA)S?(-?SPE[CZ]IAL|-?KÜCHE|-?REZEPTE?)?$/.test(squash(p)));
    if (si >= 0) { special = squash(parts[si]).startsWith('MAYA') ? 'Maya' : 'Maria'; parts.splice(si, 1); }
    let category = '';
    if (parts.length) {
      const c = CATS.find(c => squash(c) === squash(parts[0]));
      const a = CAT_ALIAS[squash(parts[0])];
      if (c) { category = c; parts.shift(); } else if (a && CATS.includes(a)) { category = a; if (squash(parts[0]).startsWith(squash(a))) parts.shift(); } // „Kuchen“ bleibt als Stichwort, „Suppen“ nicht
    }
    return { category, tags: parts, special };
  }
  // Kästen (Tipp, Hinweis, Backform …): erste Zeile ist die Überschrift
  function boxText(ls) {
    if (!ls.length) return '';
    const [hd, ...rest] = ls;
    if (!rest.length) return marked(joinSegs([hd]));
    const body = marked(joinSegs(rest));
    return /^tipp/i.test(hd.text) ? body : `${UPPER(hd.text) ? titleCase(hd.text) : hd.text}: ${body}`;
  }
  function splitBoxes(ls) {
    const out = [];
    ls.forEach((l, i) => { if (!i || l.y - ls[i - 1].y > l.h * 2.4) out.push([]); out[out.length - 1].push(l); });
    return out;
  }
  function stepFrom(segs) {
    const txt = plain(segs);
    const dot = txt.indexOf('·');
    if (dot > 0 && dot <= 50) {
      // Kurztitel bis zum „·“, Rest als Beschreibung
      let n = 0; const rest = [];
      for (const sg of segs) {
        if (n > dot) { rest.push(sg); continue; }
        const k = sg.s.indexOf('·');
        if (k >= 0 && n + sg.s.length > dot) rest.push({ ...sg, s: sg.s.slice(k + 1) });
        n += sg.s.length;
      }
      return { t: txt.slice(0, dot).trim(), x: marked(rest) };
    }
    return { t: '', x: marked(segs) };
  }

  // „Zutaten: …“ am Anfang eines Schritts, danach optional „So geht’s: …“ oder „Zubereitung: …“
  const VARIANT = /^(?:\*\*)?Zutaten:(?:\*\*)?\s*(.+?)\s*(?:(?:\*\*)?(?:So geht\S?s|Zubereitung):(?:\*\*)?\s*(.*))?$/is;
  // Menge vorne abtrennen („1 EL Sojasauce“, „ca. 30 g (1 oz) rote Zwiebel“), wie parseIng in index.html
  const UNIT = /^((?:ca\.\s*)?[\d½¼¾⅓⅔.,/–\-\s]+\s*(?:g|kg|mg|ml|l|cl|dl|EL|TL|Msp\.?|Prise[n]?|Zehen?|Stück|Stk\.?|Handvoll|Dosen?|Bund|Becher|Pck\.?|Päckchen|Scheiben?|Tassen?|Blätter|Zweige?|Spritzer)?\.?)\s+(.+)$/i;
  function splitAmount(t) {
    t = t.replace(/\s+/g, ' ').trim();
    const m = t.match(UNIT);
    if (!m) return { a: '', n: t };
    const alt = m[2].match(/^(\([^)]*\d[^)]*\))\s+(.+)$/); // „(1 oz)“ gehört zur Menge
    return { a: (m[1].trim() + (alt ? ' ' + alt[1] : '')).replace(/(\d)([a-zA-ZäöüÄÖÜ])/g, '$1 $2'), n: (alt ? alt[2] : m[2]).trim() };
  }

  function parseCard({ items }, opt = {}) {
    const CATS = opt.cats || [];
    let all = lines(items, false);
    // „Meine Notizen“ am Kartenende abschneiden
    const notes = all.find(l => /^(MEINE)?NOTIZEN$/.test(squash(l.text)));
    if (notes) { items = items.filter(it => it.y < notes.y - 2); all = lines(items, false); }
    const runs = all.flatMap(l => l.runs);

    const labelLine = all.slice(0, 3).find(l => /REZEPTKARTE/.test(squash(l.text)));
    // Überschriften-Paar auf einer Zeile suchen: „ZUBEREITUNG“ kann auch eine Merkmalsangabe
    // weiter oben sein (Zubereitungszeit), das ist nicht die Spaltenüberschrift
    let hZ = null, hS = null;
    for (const z of runs.filter(r => squash(r.text) === 'ZUTATEN')) {
      hS = runs.find(r => squash(r.text) === 'ZUBEREITUNG' && r.x > z.x && Math.abs(z.y - r.y) <= z.h) || null;
      if (hS) { hZ = z; break; }
    }
    if (!hZ && !labelLine) return null;

    // Kopfzeilen bis zur Merkmalszeile (MENGE, ZEIT, …: nur Großbuchstaben, darunter die Werte)
    const yLimit = hZ ? Math.min(hZ.y, hS.y) : Infinity;
    const top = all.filter(l => l !== labelLine && l.y < yLimit);
    const maxH = Math.max(0, ...top.slice(0, 4).map(l => l.h));
    const metaLine = top.find(l => UPPER(l.text) && l.h < maxH * 0.6 && top.some(v => v.y > l.y && v.y - l.y < l.h * 3.2 && !UPPER(v.text)));
    const yMeta = metaLine ? metaLine.y : yLimit;
    const head = top.filter(l => l.y < yMeta - 2);
    const tLines = head.filter(l => l.h >= maxH * 0.8);
    const title = plain(joinSegs(tLines));
    const subtitle = plain(joinSegs(head.filter(l => l.h < maxH * 0.8 && l.y > (tLines[0]?.y ?? 0))));
    if (!title) return null;

    const meta = [];
    let yAfterMeta = yMeta;
    if (metaLine) {
      const vals = [];
      for (const v of all) {
        if (v.y <= metaLine.y + 1 || v.y >= yLimit - 2) continue;
        const prev = vals[vals.length - 1];
        if (prev ? v.y - prev.y < prev.h * 1.8 : v.y - metaLine.y < metaLine.h * 3.2) vals.push(v); else break;
      }
      metaLine.runs.forEach((r, i) => {
        const nx = metaLine.runs[i + 1]?.x ?? Infinity;
        const v = plain(joinSegs(lines(vals.flatMap(l => l.items).filter(it => it.x >= r.x - 4 && it.x < nx - 4), false)));
        meta.push({ k: squash(r.text), label: titleCase(r.text), v: v === '–' ? '' : v });
      });
      if (vals.length) yAfterMeta = vals[vals.length - 1].y;
    }
    const pick = re => meta.find(m => !m.used && re.test(m.k) && (m.used = true));
    const servings = pick(/^(MENGE|ERGIBT|PORTIONEN?|STÜCK|FÜR)$/)?.v || '';
    let cookware = pick(/^(KOCHGESCHIRR|GESCHIRR|FORM|BACKFORM)$/)?.v || '';
    // Teig-/Gehzeit (Pizza, Brot) zählt nicht zur Zeit, sie steht als eigenes Merkmal auf der Karte
    const dough = pick(/^(TEIGZEIT|GEHZEIT|TEIGRUHE|TEIGFÜHRUNG|GARE|STOCKGARE|STÜCKGARE|REIFEZEIT)$/);
    const doughMinutes = dough ? toMinutes(dough.v) : null;
    const hyd = pick(/^(HYDRATION|HYDRATATION|WASSERANTEIL|TEIGAUSBEUTE)$/);
    const hydration = hyd && /(\d+(?:[.,]\d+)?)/.test(hyd.v) ? Math.round(parseFloat(hyd.v.match(/(\d+(?:[.,]\d+)?)/)[1].replace(',', '.')) - (hyd.k === 'TEIGAUSBEUTE' ? 100 : 0)) : null;
    let minutes = null;
    const total = pick(/^(GESAMTZEIT|GESAMT|ZEIT|DAUER)$/);
    if (total) minutes = toMinutes(total.v);
    else {
      const parts = meta.filter(m => !m.used && /ZEIT|DAUER|GARE|RUHE|KOCHEN|MARINIER|VORBEREITUNG|ZUBEREITUNG/.test(m.k));
      const sum = parts.filter(m => !/optional/i.test(m.v)).map(m => toMinutes(m.v)).filter(Boolean);
      if (sum.length) minutes = sum.reduce((a, b) => a + b, 0);
      if (parts.length === 1 && sum.length) parts[0].used = true;
    }
    const extra = {};
    const dietOf = v => (opt.diets || []).find(d => d.toLowerCase() === v.toLowerCase());
    for (const m of meta) {
      if (m.used || !m.v) continue;
      if (/^(ERNÄHRUNG|KÜCHE|ART)$/.test(m.k) && dietOf(m.v)) { extra.diet = dietOf(m.v); m.used = true; }
      else if (m.k === 'KÜCHE') { extra.cuisine = m.v; m.used = true; }
      else if (m.k === 'SCHWIERIGKEIT' && (opt.diffs || []).includes(m.v.toLowerCase())) { extra.difficulty = m.v.toLowerCase(); m.used = true; }
    }
    const metaNotes = meta.filter(m => !m.used && m.v).map(m => `${m.label}: ${m.v}`);

    const { category, tags, special } = parseLabel(labelLine ? labelText(lines(labelLine.items, false)[0]) : '', CATS, opt.tags || []);
    const ingredients = [], steps = [], boxes = [];

    if (hZ) {
      const yBody = Math.min(hZ.y, hS.y), xR = hS.x;
      const body = all.filter(l => l.y > yBody + 2);
      // Kasten über die ganze Breite unten (z. B. „Tipps & Tricks“)
      const cross = body.find(l => l.runs.some(r => r.x < xR - 6 && r.x2 > xR + 6));
      let yFull = Infinity;
      if (cross) {
        const prev = body.filter(l => l.y < cross.y && l.x < xR - 6).pop();
        yFull = prev && cross.y - prev.y < cross.h * 2.2 && prev.text.length < 40 ? prev.y : cross.y;
        boxes.push(boxText(lines(items.filter(it => it.y >= yFull - 1), false)));
      }
      const inBody = it => it.y > yBody + 2 && it.y < yFull - 1;

      // Linke Spalte: Zutaten (Menge | Zutat), Zwischenüberschriften, danach eingerückte Kästen
      const left = lines(items.filter(it => inBody(it) && it.x < xR - 6), false);
      const second = left.filter(l => l.runs.length > 1).map(l => l.runs[1].x).sort((a, b) => a - b);
      const nameX = second.length ? second[second.length >> 1] : hZ.x + 1e4;
      const boxAt = left.findIndex(l => l.x > hZ.x + 5 && l.x < nameX - 10);
      const ingL = boxAt < 0 ? left : left.slice(0, boxAt);
      if (boxAt >= 0) for (const b of splitBoxes(left.slice(boxAt)).reverse()) {
        // Kasten „Backform“ o. ä. wird zum Kochgeschirr
        if (!cookware && b.length > 1 && /^(BACKFORM|FORM|KOCHGESCHIRR|GESCHIRR)$/.test(squash(b[0].text))) cookware = plain(joinSegs(b.slice(1)));
        else boxes.unshift(boxText(b));
      }
      let lastY = -1e9, cur = null;
      for (const l of ingL) {
        // Zwischenüberschrift („SUPPENBASIS“, „ZUM ABSCHMECKEN“), darf in die Zutatenspalte ragen
        if (l.runs.length === 1 && UPPER(l.text) && l.text.length > 2 && !/\d/.test(l.text) && l.x < nameX - 3) { ingredients.push({ a: '', n: l.text }); cur = null; lastY = l.y; continue; }
        const part = f => plain(lines(l.items.filter(f), false).flatMap(x => x.segs));
        const a = part(it => it.x < nameX - 3), n = part(it => it.x >= nameX - 3);
        if (!n && UPPER(a) && a.length > 2 && !/\d/.test(a)) { ingredients.push({ a: '', n: a }); cur = null; lastY = l.y; continue; }
        if (cur && l.y - lastY < l.h * 1.7) { if (a) cur.a = (cur.a + ' ' + a).trim(); if (n) cur.n = (cur.n + ' ' + n).trim(); }
        else { cur = { a, n }; ingredients.push(cur); }
        lastY = l.y;
      }
      // Leerzeichen zwischen Zahl und Einheit sicherstellen („220g“ → „220 g“)
      for (const i of ingredients) i.a = i.a.replace(/(\d)([a-zA-ZäöüÄÖÜ])/g, '$1 $2');

      // Rechte Spalte: nummerierte Schritte, danach evtl. ein Kasten („Tipp“, „Das Besondere“)
      const right = lines(items.filter(it => inBody(it) && it.x >= xR - 20), false);
      const isNum = l => l.runs.length > 1 && /^\d{1,2}\.?$/.test(l.runs[0].text);
      const tx = right.filter(isNum).map(l => l.runs[1].x).sort((a, b) => a - b);
      const textX = tx.length ? tx[tx.length >> 1] : xR;
      let st = null, box = null;
      for (const l of right) {
        if (isNum(l)) { st = []; steps.push(st); st.push({ segs: l.runs.slice(1).flatMap((r, i) => i ? [{ s: ' ', b: false }, ...r.segs] : r.segs) }); continue; }
        if (!box && st && l.x < textX - 8) { box = []; }
        if (box) box.push(l); else if (st) st.push(l); else { st = [l]; steps.push(st); }
      }
      if (box) boxes.push(boxText(box));
    } else {
      // Freies Layout ohne „Zutaten/Zubereitung“: nummerierte Blöcke werden Schritte, der Rest Hinweise
      const body = all.filter(l => l.y > yAfterMeta + 2);
      const bodyH = Math.min(...body.map(l => l.h));
      const big = body.filter(l => l.h > bodyH * 1.5 && l.runs.length === 1);
      const nums = body.flatMap(l => l.runs.map((r, i) => ({ r, l, i }))).filter(({ r, l, i }) => /^\d{1,2}\.?$/.test(r.text) && l.runs[i + 1] && l.runs[i + 1].x - r.x2 < r.h * 3);
      const cols = [...new Set(nums.map(n => Math.round(n.r.x / 40)))].map(k => nums.filter(n => Math.round(n.r.x / 40) === k)[0].r.x).sort((a, b) => a - b);
      const colOf = x => cols.filter(c => c <= x + 25).length - 1;
      const used = new Set(nums.flatMap(n => n.r.items));
      const blocks = nums.sort((a, b) => +a.r.text.replace('.', '') - +b.r.text.replace('.', '')).map(n => {
        const c = colOf(n.r.x), x0 = cols[c] - 25, x1 = cols[c + 1] != null ? cols[c + 1] - 25 : Infinity;
        const below = nums.filter(m => colOf(m.r.x) === c && m.r.y > n.r.y + 1).map(m => m.r.y);
        const yEnd = below.length ? Math.min(...below) - 2 : Infinity;
        const its = items.filter(it => it.y > n.r.y - n.r.h * 0.6 && it.y < yEnd && it.x >= x0 && it.x < x1 && !n.r.items.includes(it));
        its.forEach(it => used.add(it));
        return lines(its, false);
      });
      for (const ls of blocks) {
        if (!ls.length) continue;
        const [hd, ...rest] = ls;
        steps.push(rest.length ? [{ segs: [{ s: hd.text, b: false }, { s: ' · ', b: false }] }, ...rest] : [hd]);
      }
      const restL = lines(items.filter(it => it.y > yAfterMeta + 2 && !used.has(it) && !big.some(b => b.items.includes(it))), false);
      for (const b of splitBoxes(restL)) boxes.push(boxText(b));
      if (!steps.length) return null;
    }

    const outSteps = steps.map(st => stepFrom(joinSegs(st))).filter(s => s.x);
    const tip = [...boxes, ...metaNotes].filter(Boolean).join(' · ');
    const ings = ingredients.filter(i => i.n);
    // Karten mit Varianten (z. B. „Gurkensalat nach fünf Ideen“): jede Variante hat
    // „Zutaten: … · … So geht’s: …“ im Text. Zutaten je Variante als Gruppe übernehmen.
    if (!ings.length) {
      const withIng = outSteps.map(s => ({ s, m: s.x.match(VARIANT) })).filter(v => v.m);
      for (const { s, m } of withIng) {
        if (withIng.length > 1 && s.t) ings.push({ a: '', n: s.t.toUpperCase() });
        for (const p of m[1].replace(/\*\*/g, '').split(/\s+·\s+/)) { const i = splitAmount(p); if (i.n) ings.push(i); }
        if (m[2]) s.x = m[2].trim();
      }
    }
    if (!ings.length && !outSteps.length) return null;
    return { title, subtitle, category, ...(special ? { special } : {}), tags, servings, minutes, ...(doughMinutes ? { doughMinutes } : {}), ...(hydration > 0 ? { hydration } : {}), cookware, ingredients: ings, steps: outSteps, tip, ...extra };
  }

  // ---------- Merkmale schätzen, die nicht auf der Karte stehen ----------
  const L = 'a-zäöüß';
  const MEAT = new RegExp(`hähnchen|huhn|hühnchen|hühner(?!ei)|pute|rind(?!e\\b|en\\b)|schwein|bacon|speck|schinken|salami|chorizo|hackfleisch|(?<![${L}])hack(?![${L}])|wurst|würstchen|(?<![${L}])lamm|kalb|(?<![${L}])ente|(?<![${L}])gans|gänse|wildschwein|wildfleisch|(?<![${L}])wild(?![${L}])|(?<![${L}])reh(?![${L}])|rehrücken|hirsch|steak|gulasch|frikadelle|leberkäse|prosciutto|pancetta|fleischbrühe|beef|chicken|pork|bulgogi|roulade`, 'i');
  const FISH = /lachs|thunfisch|forelle|kabeljau|dorsch|seelachs|zander|garnele|shrimp|scampi|krabbe|muschel(?!nudel)|tintenfisch|sardelle|sardine|hering|makrele|fisch|anchovi|surimi/i;
  const ANIMAL = new RegExp(`milch|sahne|butter|käse|parmesan|mozzarella|quark|joghurt|(?<![${L}])ei(?![${L}])|eier|eigelb|eiweiß|honig|schmand|crème|creme|mascarpone|ricotta|feta|gelatine|pecorino|burrata|ghee|cheese|mayo|kefir`, 'i');
  // Pflanzliche Ersatzprodukte und Namensvettern, die sonst falsch anschlagen (Kokosmilch, Erdnussbutter, Butternut …)
  const SUBST = /(kokos|hafer|soja|mandel|reis|dinkel|cashew|erbsen|haselnuss|erdnuss|nuss|kakao|pflanzen|vegane?r?s?)[-\s]*(milch|sahne|butter|joghurt|quark|käse|creme|crème|drink|cuisine|hack)|butternut|vegan\w*|pflanzlich\w*|veggie|tofu|seitan/gi;
  const MAIN = [['Pasta', /pasta|\bmac\b|makkaroni|macaroni|nudel|spaghetti|penne|rigatoni|tagliatelle|fusilli|farfalle|lasagne|gnocchi|maultasche|spätzle|udon|ramen/i],
    ['Reis', new RegExp(`(?<![${L}])reis(?!essig|wein|mehl|papier|sirup|drink|milch|nudel)|(basmati|jasmin|milch|wild|vollkorn|langkorn|rundkorn|sushi|natur)reis|risotto`, 'i')],
    ['Kartoffeln', /kartoffel/i], ['Kürbis', /kürbis(?!kern)/i], ['Hülsenfrüchte', /linse|kichererbse|(?<!vanille|kaffee|tonka|kakao)bohne/i],
    ['Hähnchen', /hähnchen|huhn|hühnchen|pute/i], ['Rind', /rind(?!e\b|en\b)|hackfleisch|steak|beef|bulgogi|roulade/i], ['Schwein', /schwein|bacon|speck|schinken|wurst/i],
    ['Fisch', FISH], ['Eier', /\beier?\b/i], ['Käse', /käse/i]];
  const VEG = /blumenkohl|brokkoli|rosenkohl|zucchini|aubergine|paprika|spinat|möhre|karotte|gemüse|kohl|spargel|pilz|champignon/i;
  // Zutaten, die nie Hauptzutat sind (Stärke, Brühe, Würze …)
  const MINOR = /stärke|mehl|brühe|bouillon|\bfond\b|essig|sauce|soße|paste|kerne|öl\b|likör|wein|sirup|gewürz|würze/i;
  // Kategorie aus Titel und Stichworten, wenn die Karte keine bekannte nennt (z. B. „Rührkuchen“, „Würzöl“)
  // Pizza zuerst: „Pizzateig“ ist sonst Gebäck. Pizzabrötchen, -suppe & Co. sind keine Pizza.
  const PIZZA = /pizza(?!brötchen|schnecke|suppe|auflauf|toast|gewürz|sauce|soße|baguette|zopf|muffin|waffel)|pinsa|calzone/i;
  const CAT_RULES = [
    ['Pizza', PIZZA],
    ['Gebäck', /kuchen|torte|muffin|biskuit|schnitte|gugelhupf|plätzchen|keks|cookie|brownie|brot\b|brötchen|stollen|waffel|gebäck|donauwelle|bienenstich|käsesahne|rehrücken|teig\b/i],
    ['Getränk', /getränk|drink|cocktail|smoothie|limonade|punsch|glühwein/i],
    ['Saucen & Extras', /sauce|soße|dip\b|dressing|pesto|würzöl|chili.?öl|hot honey|eingelegt|chutney|marinade|extras|gewürzmischung|aufstrich/i],
    ['Dessert', /dessert|nachtisch|süß|süss|pudding|mousse|tiramisu|kompott|schneebäll|crumble|panna cotta|schmarrn/i],
    ['Frühstück', /frühstück|porridge|oats|müsli|granola/i],
    ['Suppe', /suppe|eintopf/i],
    ['Salat', /salat/i],
    ['Beilage', /beilage/i],
    ['Pasta', /pasta|nudel|spaghetti|penne|udon|lasagne|gnocchi|tagliatelle|ramen/i],
    ['Hauptgericht', /hauptgericht|veggie|gemüse|reis|risotto|curry|pfanne|fleisch|fisch|auflauf|gulasch|burger|bowl/i]];
  const SWEET = /Gebäck|Dessert|Getränk/;
  const isHeader = n => n === n.toUpperCase() && /[A-ZÄÖÜ]{3}/.test(n); // „ZUM SERVIEREN“, „AUS DEM VORRAT“
  // Teig-/Gehzeit aus Schritten und Tipp: längste Zeitangabe in einem Satz, der vom Teig handelt
  // („Teig **24 Stunden** im Kühlschrank gehen lassen“, „Gehzeit: 48 Std.“, „über Nacht gehen lassen“)
  const DOUGH = /teig|gehen|gehzeit|gare\b|gär|fermentier|poolish|biga|vorteig|sauerteig|reifen/i;
  function doughTime(r) {
    const text = [...(r.steps || []).map(s => (s.t ? s.t + ': ' : '') + s.x), r.tip].filter(Boolean).join('. ').replace(/\*\*/g, '');
    let best = 0;
    for (const sent of text.split(/(?<=[.!?·])\s+|\n/)) {
      if (!DOUGH.test(sent)) continue;
      for (const m of sent.matchAll(/(?:mind(?:estens|\.)\s*|ca\.\s*|bis (?:zu )?)?(\d+(?:[.,]\d+)?)\s*(?:[–-]\s*\d+(?:[.,]\d+)?\s*)?(Tagen?|Tage|Std\.?|Stunden?|h\b)/gi)) {
        const n = parseFloat(m[1].replace(',', '.')) * (/^tag/i.test(m[2]) ? 1440 : 60);
        if (n > best) best = n;
      }
      if (!best && /über nacht/i.test(sent)) best = 720;
    }
    // Kurze Gehzeiten (unter 2 Std.) sind kein eigenes Merkmal, die stecken in der normalen Zeit
    return best >= 120 ? Math.round(best) : null;
  }
  // Hydration = Wasser ÷ Mehl in Prozent, aus den Zutaten mit Gramm-/Milliliter-Angabe (Vorteig zählt mit).
  // Mehl ohne Menge („zum Bestäuben“) bleibt außen vor.
  const FLOUR = /mehl|tipo\s*0|semola|manitoba|hartweizengrieß/i;
  function hydrationOf(r) {
    // Steht die Hydration ausdrücklich im Rezept („Hydration 70 %“, „70 % Hydration“), gilt die
    const said = [r.subtitle, r.tip, ...(r.tags || []), ...(r.steps || []).map(s => s.x)].join(' · ').replace(/\*\*/g, '')
      .match(/hydr\w*\D{0,12}?(\d{2,3}(?:[.,]\d)?)\s*%|(\d{2,3}(?:[.,]\d)?)\s*%\s*(?:ige\w*\s*)?hydr/i);
    if (said) { const v = Math.round(parseFloat((said[1] || said[2]).replace(',', '.'))); if (v >= 40 && v <= 120) return v; }
    let flour = 0, water = 0;
    for (const i of r.ingredients || []) {
      // Menge steht meist in a, manchmal mit im Namen („500 g Mehl“)
      const n = String(i.n || ''), m = (String(i.a || '') + ' ' + n).match(/(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l|cl|dl)(?![a-zäöüß])/i);
      if (!m || /bestäub|arbeitsfläche|zum ausrollen|schieber/i.test(n)) continue;
      const v = parseFloat(m[1].replace(',', '.')) * ({ kg: 1000, l: 1000, dl: 100, cl: 10 }[m[2].toLowerCase()] || 1);
      if (FLOUR.test(n) && !/stärke/i.test(n)) flour += v;
      else if (/wasser/i.test(n) && !/rosen|orangenblüten|koch|nudel|mineral.*kohlens|tonic|soda/i.test(n)) water += v;
    }
    const h = flour >= 100 && water ? Math.round(water / flour * 100) : null;
    return h >= 40 && h <= 120 ? h : null;
  }
  function guess(r) {
    const title = String(r.title || '');
    const tagText = title + ' · ' + (r.tags || []).join(' · ');
    const isPizza = PIZZA.test(tagText + ' · ' + (r.subtitle || ''));
    const category = isPizza ? 'Pizza' : r.category || (CAT_RULES.find(([, re]) => re.test(tagText)) || [''])[0];
    const sweet = SWEET.test(category);
    const all = (r.ingredients || []).map(i => String(i.n || '')).filter(n => n && !isHeader(n));
    const ing = all.map(n => n.replace(SUBST, ' ')).join(' · ');
    // Bei Kuchen sagt der Titel nichts über Fleisch („Rehrücken“, „Schwiegermutterkuchen“)
    const hay = (sweet || /vegan|vegetar/i.test(title) ? '' : title.replace(SUBST, ' ')) + ' · ' + ing;
    const diet = /vegan/i.test(title) ? 'vegan' : MEAT.test(hay) ? 'mit Fleisch' : FISH.test(hay) ? 'mit Fisch' : all.length ? (ANIMAL.test(ing) ? 'vegetarisch' : 'vegan') : /vegetar/i.test(title) ? 'vegetarisch' : '';
    // Hauptzutat: nur Zutaten vor „Zum Servieren“ & Co., ohne Würz- und Bindemittel
    const main = [];
    for (const i of r.ingredients || []) { const n = String(i.n || ''); if (isHeader(n)) { if (/SERVIER|DEKO|GARNI|TOPPING|DAZU|BEILAGE/.test(n)) break; continue; } if (!MINOR.test(n)) main.push(n); }
    const mi = main.join(' · ');
    let mainIngredient = sweet ? '' : (MAIN.find(([, re]) => re.test(title)) || MAIN.find(([, re]) => re.test(mi)) || (VEG.test(title) ? ['Gemüse'] : ['']))[0];
    if (!mainIngredient && category === 'Pasta') mainIngredient = 'Pasta';
    const cw = (r.cookware || '') + ' ' + title;
    // Passendes Bild: erst eindeutige Gerichte am Titel, dann Kochgeschirr (Auswahl siehe illus.js)
    const T = [['pizza', /pizza|flammkuchen/i], ['burger', /burger/i], ['taco', /taco|burrito|wrap|quesadilla|fajita/i], ['sushi', /sushi|maki/i],
      ['pfannkuchen', /pfannkuchen|pancake|crêpe|crepe|waffel|kaiserschmarrn/i], ['muffin', /muffin|cupcake/i], ['kekse', /keks|plätzchen|cookie|kipferl/i],
      ['eis', /\beis\b|eiscreme|sorbet|parfait|gelato/i], ['glas', /smoothie|lassi|limo|saft|cocktail|punsch|tee\b|kakao|getränk|shake/i],
      ['sauce', /sauce|soße|dip\b|pesto|dressing|marmelade|chutney|aufstrich/i], ['brot', /brot|brötchen|focaccia|baguette|ciabatta|zopf/i],
      ['suppe', /suppe|eintopf|brühe/i], ['curry', /curry|dal\b|risotto|reis/i], ['nudeln', /pasta|nudel|spaghetti|lasagne|tagliatelle|penne|gnocchi|ravioli/i],
      ['fisch', /fisch|lachs|forelle|kabeljau|thunfisch|garnele/i], ['steak', /steak|rind|schnitzel|braten|filet/i], ['haehnchen', /hähnchen|huhn|chicken|pute/i],
      ['kartoffeln', /kartoffel|pommes|rösti/i], ['eier', /\bei(er)?\b|omelett|rührei|frittata/i]];
    const byTitle = (T.find(([, re]) => re.test(title)) || [])[0];
    const icon = category === 'Pizza' ? 'pizza' : byTitle ? byTitle : sweet || /kuchen|torte|brownie/i.test(cw) ? (category === 'Getränk' ? 'glas' : 'kuchen')
      : category === 'Suppe' ? 'suppe' : category === 'Pasta' ? 'nudeln' : category === 'Getränk' ? 'glas' : category === 'Saucen & Extras' ? 'sauce'
      : /pfanne|wok/i.test(cw) ? 'pfanne' : /blech|auflauf|ofen|form\b|gratin/i.test(cw) ? 'ofen' : /salat|schüssel|bowl/i.test(cw) || category === 'Salat' ? 'schuessel' : 'topf';
    const out = { category, diet, mainIngredient, icon };
    if (category === 'Pizza' || /brot|brötchen|focaccia|baguette|ciabatta/i.test(title)) {
      const d = doughTime(r);
      if (d) out.doughMinutes = d;
      // Pizza ohne Angabe im Text, aber mit „Zeit“ ab 10 Std.: das war die Teigzeit
      else if (category === 'Pizza' && !r.doughMinutes && r.minutes >= 600) out.doughMinutes = r.minutes;
      // Steckte die Teigzeit bisher in der Zeit, bleibt dort nur der Rest (Kneten, Belegen, Backen)
      if (out.doughMinutes && !r.doughMinutes && r.minutes >= out.doughMinutes) out.minutes = r.minutes - out.doughMinutes || null;
      const h = hydrationOf(r);
      if (h) out.hydration = h;
    }
    return out;
  }
  // Farbe der Kopfzeile → nächste Kartenfarbe
  function nearestColor(rgb, colors) {
    let best = null, bd = Infinity;
    for (const [k, [hex]] of Object.entries(colors)) {
      const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
      const d = c.reduce((s, v, i) => s + (v - rgb[i]) ** 2, 0);
      if (d < bd) { bd = d; best = k; }
    }
    return bd < 60 ** 2 ? best : null;
  }

  const api = { pack, unpack, pageItems, parseCard, parseLabel, guess, nearestColor };
  if (typeof module === 'object' && module.exports) module.exports = api; else g.NNZCard = api;
})(typeof window !== 'undefined' ? window : globalThis);
