// NomNomZilla – Rezept aus einer Internetadresse lesen, ohne Claude.
// Fast jede Rezeptseite (Chefkoch, Blogs mit WP Recipe Maker, Tasty Recipes …) liefert
// die Rezeptdaten maschinenlesbar mit: schema.org/Recipe als JSON-LD im <script>-Block.
// Dieses Modul holt die Seite, sucht das Rezept und bringt es ins NomNomZilla-Format.
// Die Feinarbeit (Kategorie, Ernährung, Hauptzutat raten) macht danach der Browser mit guess().
'use strict';
const dns = require('node:dns').promises;
const net = require('node:net');

const MAX_HTML = 4 * 1024 * 1024;
const TIMEOUT = 15000;
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 NomNomZilla';

// ---------- Text ----------
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç', frac12: '½', frac14: '¼', frac34: '¾', deg: '°', ndash: '–', mdash: '—', hellip: '…', bdquo: '„', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', sbquo: '‚', times: '×', middot: '·', reg: '®', copy: '©', trade: '™' };
function decode(s) {
  return String(s).replace(/&(#x[\da-f]+|#\d+|[a-z]+\d*);/gi, (m, e) => {
    if (e[0] === '#') { const c = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1); try { return String.fromCodePoint(c); } catch { return m; } }
    return ENT[e] ?? ENT[e.toLowerCase()] ?? m;
  });
}
// HTML-Reste entfernen, Entities auflösen, Leerraum glätten. Zweimal dekodieren: manche Seiten kodieren doppelt („&amp;amp;“).
const text = v => decode(decode(String(v ?? '')).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t ]+/g, ' ').replace(/ *\n */g, '\n').trim();
const line = v => text(v).replace(/\s+/g, ' ');
const arr = v => v == null ? [] : Array.isArray(v) ? v : [v];
const types = n => arr(n?.['@type']).map(t => String(t).replace(/^.*[/#]/, ''));

// ---------- JSON-LD finden ----------
function jsonBlocks(html) {
  const out = [];
  const re = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  for (let m; (m = re.exec(html));) {
    let raw = m[1].trim().replace(/^<!--|-->$/g, '').replace(/^\/\*<!\[CDATA\[\*\/|\/\*\]\]>\*\/$/g, '').trim();
    try { out.push(JSON.parse(raw)); continue; } catch {}
    // Häufige Fehler: rohe Zeilenumbrüche in Strings, Komma vor Klammer
    try { out.push(JSON.parse(raw.replace(/[\r\n\t]+/g, ' ').replace(/,\s*([}\]])/g, '$1'))); } catch {}
  }
  return out;
}
function findRecipes(node, out = [], seen = new Set()) {
  if (!node || typeof node !== 'object' || seen.has(node)) return out;
  seen.add(node);
  if (Array.isArray(node)) { for (const x of node) findRecipes(x, out, seen); return out; }
  if (types(node).includes('Recipe')) out.push(node);
  for (const k of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item', 'hasPart', 'about']) if (node[k]) findRecipes(node[k], out, seen);
  return out;
}

// ---------- Felder umwandeln ----------
// ISO-8601-Dauer „PT1H30M“, „P0DT0H50M“, „PT90M“ → Minuten
function isoMinutes(v) {
  const m = /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:\d+(?:\.\d+)?S)?)?$/i.exec(String(v || '').trim());
  if (!m) return null;
  const n = Math.round((+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0));
  return n > 0 ? n : null;
}
function minutesOf(r) {
  const tot = isoMinutes(r.totalTime);
  const sum = (isoMinutes(r.prepTime) || 0) + (isoMinutes(r.cookTime) || 0);
  return tot || sum || null;
}
function servingsOf(v) {
  const list = arr(v).map(line).filter(Boolean);
  // Schema erlaubt ["4", "4 Portionen"]: die ausführlichere Angabe nehmen
  let s = list.find(x => /\D/.test(x)) || list[0] || '';
  s = s.replace(/Portion\(en\)/i, 'Portionen').replace(/Person\(en\)/i, 'Personen').replace(/Stück\(e\)/i, 'Stück');
  if (/^\d+(?:[.,]\d+)?$/.test(s)) s = `${s} Portion${s === '1' ? '' : 'en'}`;
  return s.slice(0, 60);
}
// Menge vorne abtrennen: „200 g Mehl“, „1 ½ EL Öl“, „2-3 Zehe/n Knoblauch“, „1 Pck. Vanillezucker“
const UNIT = /^((?:ca\.\s*|etwa\s+)?(?:[\d½¼¾⅓⅔⅛]+(?:[.,/]\d+)?(?:\s*[½¼¾⅓⅔⅛])?)(?:\s*[–-]\s*[\d½¼¾⅓⅔⅛]+(?:[.,/]\d+)?)?\s*(?:(?:g|gr|kg|mg|ml|l|cl|dl|EL|TL|Msp|Prise[n]?|Zehe[n]?|Stück|Stk|Handvoll|Dose[n]?|Bund|Becher|Pck|Pkt|Päckchen|Packung(?:en)?|Scheibe[n]?|Tasse[n]?|Blatt|Blätter|Zweig[e]?|Spritzer|Stange[n]?|Kopf|Köpfe|Knolle[n]?|Würfel|Glas|Gläser|Tropfen|Schuss|Liter|Gramm|Kilogramm|Esslöffel|Teelöffel|cups?|tbsp|tsp|oz|lb)\.?(?:\([a-z]{1,2}\)|\/[a-z]{1,2})?(?=\s|$))?)\s+(.+)$/i;
function splitIngredient(t) {
  t = line(t);
  if (!t) return null;
  const m = t.match(UNIT);
  if (!m) {
    const nb = t.match(/^(.+?),?\s+(nach Bedarf|nach Geschmack|etwas|n\. B\.)$/i);
    return nb ? { a: nb[2], n: nb[1] } : { a: '', n: t };
  }
  return { a: m[1].trim().replace(/(\d)([a-zA-ZäöüÄÖÜ])/g, '$1 $2'), n: m[2].trim() };
}
// Zeitangaben fett, wie auf den Rezeptkarten: „10 Minuten“ → „**10 Minuten**“
const boldTimes = x => x.replace(/(?<![\d*])((?:ca\.\s*)?\d+(?:[,.]\d+)?(?:\s*(?:–|-|bis)\s*\d+(?:[,.]\d+)?)?\s*(?:Minuten|Min\.|Stunden|Std\.|Sekunden|Sek\.|Tage)(?![\wäöü]))/g, '**$1**');
// Anleitung: Text, HowToStep, HowToSection (mit itemListElement), ItemList – beliebig verschachtelt
function stepsOf(v) {
  const out = [];
  const add = (x, t = '') => {
    // Ein langer Text ohne Struktur (z. B. Chefkoch): an Absätzen teilen
    for (const p of text(x).split(/\n\s*\n|\n/).map(s => s.trim()).filter(Boolean)) { out.push({ t, x: p }); t = ''; }
  };
  const walk = (n, section) => {
    if (n == null) return;
    if (typeof n === 'string') return add(n, section.take());
    if (Array.isArray(n)) { for (const x of n) walk(x, section); return; }
    const ty = types(n);
    if (ty.includes('HowToSection') || (n.itemListElement && !n.text)) {
      const name = line(n.name);
      let pending = name;
      const sec = { take: () => { const t = pending; pending = ''; return t; } };
      return walk(n.itemListElement || n.steps, sec);
    }
    const body = n.text ?? n.description ?? n.name ?? '';
    const name = line(n.name);
    // Kurztitel nur, wenn der Name kurz und nicht bloß der Anfang des Texts ist
    const head = section.take();
    const own = name && name.length <= 40 && !line(body).startsWith(name.replace(/[.…]+$/, '')) ? name : '';
    add(body, head || own);
  };
  walk(v, { take: () => '' });
  return out.filter(s => s.x.length > 1).slice(0, 30).map(s => ({ t: s.t.slice(0, 50), x: boldTimes(s.x).slice(0, 1500) }));
}
function keywordsOf(r) {
  const kw = arr(r.keywords).flatMap(k => String(k).split(','));
  const all = [...arr(r.recipeCategory), ...kw].map(line).filter(k => k && k.length <= 30);
  const seen = new Set();
  return all.filter(k => { const n = k.toLowerCase(); if (seen.has(n)) return false; seen.add(n); return true; });
}
function imageOf(v) {
  for (const x of arr(v)) {
    const u = typeof x === 'string' ? x : x?.url || x?.contentUrl;
    if (u && /^https?:\/\//i.test(u)) return String(u);
  }
  return '';
}

function mapRecipe(r, url) {
  const kw = keywordsOf(r);
  return {
    title: line(r.name || r.headline).slice(0, 120),
    subtitle: line(r.description).slice(0, 300),
    category: line(arr(r.recipeCategory)[0]),
    cuisine: line(arr(r.recipeCuisine)[0]).slice(0, 40),
    minutes: minutesOf(r),
    servings: servingsOf(r.recipeYield ?? r.yield),
    tags: kw.slice(0, 6),
    ingredients: arr(r.recipeIngredient ?? r.ingredients).map(splitIngredient).filter(Boolean).slice(0, 60),
    steps: stepsOf(r.recipeInstructions),
    tip: '',
    image: imageOf(r.image),
    sourceUrl: url
  };
}

function extract(html, url) {
  const found = [];
  for (const b of jsonBlocks(html)) findRecipes(b, found);
  return found.map(r => mapRecipe(r, url)).filter(r => r.title && (r.ingredients.length || r.steps.length));
}

// Sichtbarer Text der Seite, falls kein Rezept in den Daten steckt (für den optionalen Claude-Import)
function pageText(html) {
  const body = html.replace(/<(script|style|noscript|svg|nav|footer|header|form)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|p|div|li|h[1-6]|tr|section|article)\b[^>]*>/gi, '\n');
  return text(body).replace(/\n{2,}/g, '\n').slice(0, 15000);
}
const titleOf = html => line((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || '');

// ---------- Seite holen ----------
// Nur öffentliche Adressen: der Server soll nicht als Sprungbrett ins Heimnetz dienen.
function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return privateIp(v.slice(7));
  return v === '::1' || v === '::' || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || /^ff/.test(v);
}
async function checkHost(u) {
  if (!/^https?:$/.test(u.protocol)) throw Object.assign(new Error('Nur http- und https-Adressen'), { status: 400, code: 'bad_url' });
  if (process.env.URL_IMPORT_ALLOW_PRIVATE === '1') return;
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const addrs = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true }).catch(() => { throw Object.assign(new Error('Adresse nicht gefunden'), { status: 502, code: 'not_found_host' }); })).map(a => a.address);
  if (!addrs.length || addrs.some(privateIp)) throw Object.assign(new Error('Adressen im eigenen Netz werden nicht abgerufen'), { status: 400, code: 'private_url' });
}
// Adresse abrufen: Weiterleitungen selbst verfolgen, damit jedes Ziel geprüft wird
async function get(raw, { max, accept }) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { throw Object.assign(new Error('Keine gültige Adresse'), { status: 400, code: 'bad_url' }); }
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT);
  try {
    for (let hop = 0; hop < 6; hop++) {
      await checkHost(u);
      let r;
      try {
        r = await fetch(u, { redirect: 'manual', signal: ctl.signal, headers: { 'User-Agent': UA, Accept: accept, 'Accept-Language': 'de-DE,de;q=0.9,en;q=0.6' } });
      } catch (e) { throw Object.assign(new Error(ctl.signal.aborted ? 'Zeitüberschreitung' : 'Seite nicht erreichbar'), { status: 502, code: ctl.signal.aborted ? 'timeout' : 'unreachable' }); }
      if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { u = new URL(r.headers.get('location'), u); continue; }
      if (!r.ok) throw Object.assign(new Error(`Seite antwortet mit ${r.status}`), { status: 502, code: 'http_' + r.status });
      const chunks = []; let size = 0, cut = false;
      for await (const c of r.body) { size += c.length; if (size > max) { cut = true; break; } chunks.push(c); }
      return { buf: Buffer.concat(chunks), type: r.headers.get('content-type') || '', url: u.href, cut };
    }
    throw Object.assign(new Error('Zu viele Weiterleitungen'), { status: 502, code: 'redirects' });
  } finally { clearTimeout(timer); }
}
async function fetchPage(raw) {
  const { buf, type, url } = await get(raw, { max: MAX_HTML, accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8' });
  // Als UTF-8 lesen, außer Server oder Seite nennen einen anderen Zeichensatz
  const cs = (/charset=([\w-]+)/i.exec(type) || /<meta[^>]+charset=["']?([\w-]+)/i.exec(buf.subarray(0, 4096).toString('latin1')) || [])[1] || 'utf-8';
  let html; try { html = new TextDecoder(cs.toLowerCase()).decode(buf); } catch { html = buf.toString('utf8'); }
  return { html, url };
}
// Rezeptbild herunterladen (JPEG, PNG oder WebP bis 8 MB). Fehler sind egal: dann eben ohne Foto.
const MAGIC = [['jpg', b => b[0] === 0xff && b[1] === 0xd8], ['png', b => b[0] === 0x89 && b[1] === 0x50], ['webp', b => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP']];
async function fetchImage(raw) {
  try {
    const { buf, cut } = await get(raw, { max: 8 * 1024 * 1024, accept: 'image/webp,image/jpeg,image/png;q=0.9' });
    const ext = !cut && buf.length > 500 && (MAGIC.find(([, ok]) => ok(buf)) || [])[0];
    return ext ? { buf, ext } : null;
  } catch { return null; }
}

async function importUrl(raw) {
  const { html, url } = await fetchPage(raw);
  const recipes = extract(html, url);
  return recipes.length ? { url, recipes } : { url, recipes: [], title: titleOf(html), text: pageText(html) };
}

module.exports = { importUrl, fetchImage, extract, isoMinutes, splitIngredient, stepsOf, privateIp, pageText };
