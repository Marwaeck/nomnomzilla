// NomNomZilla – kleiner Server ohne externe Abhängigkeiten.
// Speichert alle Rezepte als JSON in DATA_DIR, liefert die Web-App aus
// liest Rezepte von Internetadressen und leitet den Import (Text/PDF) an die Anthropic-API weiter.
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { importUrl, fetchImage } = require('./recipeurl');

const PORT = +process.env.PORT || 8080;
const DATA_DIR = process.env.DATA_DIR || '/data';
const PUBLIC_DIR = path.join(__dirname, 'public');
const SEED_FILE = path.join(__dirname, 'seed', 'recipes.json');
const DB_FILE = path.join(DATA_DIR, 'recipes.json');
const APP_PASSWORD = process.env.APP_PASSWORD || '';
const API_KEY = process.env.ANTHROPIC_API_KEY || '';
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';
const API_BASE = (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, '');
const MAX_BODY = 40 * 1024 * 1024;
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const BACKUP_KEEP = Math.max(0, Math.floor(+(process.env.BACKUP_KEEP ?? 30) || 0));
const PLAN_FILE = path.join(DATA_DIR, 'plan.json');
const PHOTO_DIR = path.join(DATA_DIR, 'photos');
const TRASH_FILE = path.join(DATA_DIR, 'trash.json');
const TRASH_DAYS = Math.max(0, +(process.env.TRASH_DAYS ?? 30) || 0);
const DAY_MS = 24 * 60 * 60 * 1000;

// ---------- Version ----------
// VERSION-Datei = sichtbare Versionsnummer. BUILD_SHA setzt der Docker-Build (Git-Commit);
// ohne ihn dient ein Hash über VERSION und public/ als Build-Kennung.
const VERSION = (() => { try { return fs.readFileSync(path.join(__dirname, 'VERSION'), 'utf8').trim(); } catch { return '0.0.0'; } })();
const BUILD = (process.env.BUILD_SHA || '').slice(0, 7) || (() => {
  const h = crypto.createHash('sha1').update(VERSION);
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1)) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else h.update(e.name).update(fs.readFileSync(f)); } };
  try { walk(PUBLIC_DIR); } catch {}
  return h.digest('hex').slice(0, 7);
})();

// ---------- Rechte (Unraid: nobody:users = 99:100) ----------
// Startet der Container als root, gehört der Datenordner danach PUID:PGID
// und der Server läuft mit diesen Rechten weiter.
fs.mkdirSync(DATA_DIR, { recursive: true });
if (process.getuid && process.getuid() === 0) {
  const uid = +(process.env.PUID ?? 99), gid = +(process.env.PGID ?? 100);
  const own = p => { try { fs.chownSync(p, uid, gid); } catch (e) { console.warn('chown', p, e.message); } };
  own(DATA_DIR);
  for (const f of fs.readdirSync(DATA_DIR)) own(path.join(DATA_DIR, f));
  if (uid !== 0) { process.setgid(gid); process.setuid(uid); }
}

// ---------- Speicher ----------
let recipes = new Map();
function load() {
  let list = [];
  if (fs.existsSync(DB_FILE)) list = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  else if (fs.existsSync(SEED_FILE)) { list = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8')); recipes = new Map(list.map(r => [r.id, r])); persist(); }
  recipes = new Map(list.map(r => [r.id, r]));
}
function persist() {
  autoBackup();
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify([...recipes.values()], null, 1));
  fs.renameSync(tmp, DB_FILE);
}

// ---------- Automatische Sicherung ----------
// Vor der ersten Änderung eines Tages wird der bisherige Stand nach
// /data/backups/recipes-JJJJ-MM-TT.json kopiert. So gibt es pro Tag mit
// Änderungen genau eine Sicherung vom Stand davor. Die neuesten BACKUP_KEEP
// Dateien bleiben liegen, ältere werden gelöscht. BACKUP_KEEP=0 schaltet aus.
const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function listBackups() {
  try { return fs.readdirSync(BACKUP_DIR).filter(f => /^recipes-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort(); } catch { return []; }
}
function autoBackup() {
  if (!BACKUP_KEEP || !fs.existsSync(DB_FILE)) return;
  try {
    const target = path.join(BACKUP_DIR, `recipes-${day()}.json`);
    if (fs.existsSync(target)) return;
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    fs.copyFileSync(DB_FILE, target);
    const all = listBackups();
    for (const f of all.slice(0, Math.max(0, all.length - BACKUP_KEEP))) fs.unlinkSync(path.join(BACKUP_DIR, f));
    console.log(`Automatische Sicherung: ${path.basename(target)}`);
  } catch (e) { console.warn('Sicherung fehlgeschlagen:', e.message); }
}
function backupInfo() {
  const all = listBackups();
  return { keep: BACKUP_KEEP, count: all.length, last: all.length ? all.at(-1).slice(8, 18) : null };
}

// ---------- Einkaufsliste und Wochenplan ----------
// Liegen getrennt von den Rezepten in plan.json, damit das Abhaken im Laden
// nicht jedes Mal die ganze Rezeptdatei neu schreibt und an alle schickt.
// shopping: [{id,n,a,rid,rt,done,by,at}]  week: {"JJJJ-MM-TT":[{id,rid,txt,por,by}]}
let plan = { shopping: [], week: {} };
function loadPlan() {
  try { const p = JSON.parse(fs.readFileSync(PLAN_FILE, 'utf8')); plan = { shopping: Array.isArray(p.shopping) ? p.shopping : [], week: p.week && typeof p.week === 'object' ? p.week : {} }; } catch {}
}
function persistPlan() {
  // Tage, die länger als 8 Wochen zurückliegen, fliegen raus
  const old = day(new Date(Date.now() - 56 * 864e5));
  for (const d of Object.keys(plan.week)) if (d < old || !plan.week[d]?.length) delete plan.week[d];
  plan.updatedAt = Date.now();
  const tmp = PLAN_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(plan));
  fs.renameSync(tmp, PLAN_FILE);
  for (const res of clients) res.write('event: plan\ndata: {}\n\n');
}
const str = (v, n) => String(v ?? '').slice(0, n);
const okId = v => /^[\w-]{6,40}$/.test(String(v || ''));
const shopItem = (o, by) => ({ id: okId(o?.id) && !plan.shopping.some(x => x.id === o.id) ? o.id : newId(), n: str(o?.n, 160), a: str(o?.a, 60), rid: o?.rid ? str(o.rid, 80) : null, rt: str(o?.rt, 120), done: !!o?.done, by: str(o?.by || by, 24), at: Date.now() });
const weekEntry = o => ({ id: okId(o?.id) ? o.id : newId(), rid: o?.rid ? str(o.rid, 80) : null, txt: str(o?.txt, 120), por: +o?.por > 0 && +o.por < 100 ? +o.por : null, by: str(o?.by, 24), shop: !!o?.shop });

// ---------- Fotos ----------
// Fotos liegen als Dateien in /data/photos, im Rezept steht nur der Dateiname.
// So bleibt recipes.json klein und der Live-Abgleich schnell.
const PHOTO_RE = /^[\w-]{8,40}\.(jpg|png|webp)$/;

// ---------- Papierkorb ----------
// Gelöschte Rezepte landen mit deletedAt in trash.json und bleiben TRASH_DAYS
// Tage wiederherstellbar. recipes.json und die Sicherungen bleiben unverändert
// im bisherigen Format. TRASH_DAYS=0 löscht wie früher sofort endgültig.
let trash = new Map();
function loadTrash() {
  try { trash = new Map(JSON.parse(fs.readFileSync(TRASH_FILE, 'utf8')).filter(r => r && r.id).map(r => [r.id, r])); }
  catch (e) { if (e.code !== 'ENOENT') console.warn('Papierkorb nicht lesbar:', e.message); trash = new Map(); }
}
function persistTrash() {
  const tmp = TRASH_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify([...trash.values()], null, 1));
  fs.renameSync(tmp, TRASH_FILE);
}
// Fotos eines Rezepts erst löschen, wenn es endgültig weg ist (Papierkorb abgelaufen,
// endgültig gelöscht oder TRASH_DAYS=0). Solange es im Papierkorb liegt, bleiben sie.
function dropPhotos(r) {
  for (const p of Array.isArray(r?.photos) ? r.photos : []) {
    if (!PHOTO_RE.test(p?.f || '') || [...recipes.values()].some(x => Array.isArray(x.photos) && x.photos.some(y => y?.f === p.f))) continue;
    try { fs.unlinkSync(path.join(PHOTO_DIR, p.f)); } catch {}
  }
}
function purgeTrash() {
  const limit = Date.now() - TRASH_DAYS * DAY_MS;
  let n = 0;
  for (const [id, r] of trash) if (!TRASH_DAYS || !(r.deletedAt > limit)) { trash.delete(id); dropPhotos(r); n++; }
  if (n) { persistTrash(); console.log(`Papierkorb: ${n} Rezept${n === 1 ? '' : 'e'} endgültig gelöscht`); }
  return n;
}
const trashInfo = () => ({ days: TRASH_DAYS, count: trash.size });

load();
loadPlan();
loadTrash();
purgeTrash();
autoBackup();
console.log(`NomNomZilla: ${recipes.size} Rezepte aus ${DB_FILE}${trash.size ? `, ${trash.size} im Papierkorb` : ''}`);

// ---------- Live-Aktualisierung (Server-Sent Events) ----------
const clients = new Set();
function broadcast() { for (const res of clients) res.write('event: changed\ndata: {}\n\n'); }
setInterval(() => { for (const res of clients) res.write(': ping\n\n'); }, 25000).unref();
setInterval(() => { if (purgeTrash()) broadcast(); }, 60 * 60 * 1000).unref();

// ---------- Hilfen ----------
const send = (res, code, body, type = 'application/json; charset=utf-8') => {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { reject(Object.assign(new Error('too_large'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch (e) { reject(Object.assign(e, { status: 400 })); } });
    req.on('error', reject);
  });
}
const clean = o => { const r = { ...(o && typeof o === 'object' ? o : {}) }; delete r.id; return r; };
const newId = () => crypto.randomBytes(9).toString('base64url');
function authorized(req) {
  if (!APP_PASSWORD) return true;
  const h = req.headers.authorization || '';
  if (!h.startsWith('Basic ')) return false;
  const pass = Buffer.from(h.slice(6), 'base64').toString().split(':').slice(1).join(':');
  const a = Buffer.from(pass), b = Buffer.from(APP_PASSWORD);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };

// ---------- Claude ----------
async function askClaude({ prompt, images }) {
  const content = [];
  for (const img of (images || []).slice(0, 4)) {
    const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/.exec(img || '');
    if (m) content.push({ type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } });
  }
  content.push({ type: 'text', text: String(prompt || '').slice(0, 60000) });
  const r = await fetch(API_BASE + '/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODEL, max_tokens: 16000, system: 'Du bist ein präziser Rezept-Parser. Antworte ausschließlich mit gültigem JSON, ohne Erklärungen und ohne Markdown-Codeblock.', messages: [{ role: 'user', content }] })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const code = r.status === 429 ? 'rate_limited' : r.status === 401 ? 'bad_api_key' : 'api_error';
    throw Object.assign(new Error(j?.error?.message || 'API-Fehler'), { status: 502, code });
  }
  const text = (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('').trim()
    .replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const start = text.search(/[[{]/);
  try { return JSON.parse(start > 0 ? text.slice(start) : text); }
  catch { throw Object.assign(new Error('Antwort war kein JSON'), { status: 502, code: 'invalid_json' }); }
}

// ---------- Routen ----------
async function api(req, res, url) {
  const p = url.pathname;
  if (p === '/api/config') return send(res, 200, { ai: !!API_KEY, model: API_KEY ? MODEL : null, version: VERSION, build: BUILD, backups: backupInfo(), trash: trashInfo() });
  if (p === '/api/version') return send(res, 200, { version: VERSION, build: BUILD });
  if (p === '/api/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 3000\n\n'); clients.add(res); req.on('close', () => clients.delete(res)); return;
  }
  if (p === '/api/backup') {
    const name = `nomnomzilla-${new Date().toISOString().slice(0, 10)}.json`;
    res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="${name}"` });
    return res.end(JSON.stringify([...recipes.values()], null, 1));
  }
  if (p === '/api/ai' && req.method === 'POST') {
    if (!API_KEY) return send(res, 503, { code: 'sampling_disabled' });
    return send(res, 200, await askClaude(await readBody(req)));
  }
  // Einkaufsliste und Wochenplan
  if (p === '/api/plan' && req.method === 'GET') return send(res, 200, plan);
  if (p === '/api/shopping' && req.method === 'POST') {
    const body = await readBody(req);
    const items = (Array.isArray(body.items) ? body.items : [body]).filter(i => i && String(i.n || '').trim()).slice(0, 300).map(i => shopItem(i, body.by));
    plan.shopping.push(...items); persistPlan();
    return send(res, 201, { ids: items.map(i => i.id) });
  }
  if (p === '/api/shopping/bulk' && req.method === 'POST') {
    // {ids:[…], done:true|false} oder {ids:[…], remove:true} oder {remove:'done'|'all'}
    const body = await readBody(req);
    const ids = new Set(Array.isArray(body.ids) ? body.ids : []);
    if (body.remove === 'all') plan.shopping = [];
    else if (body.remove === 'done') plan.shopping = plan.shopping.filter(i => !i.done);
    else if (body.remove) plan.shopping = plan.shopping.filter(i => !ids.has(i.id));
    else if ('done' in body) for (const i of plan.shopping) if (ids.has(i.id)) i.done = !!body.done;
    persistPlan();
    return send(res, 200, { ok: true });
  }
  const sm = /^\/api\/shopping\/([\w-]{1,40})$/.exec(p);
  if (sm) {
    const i = plan.shopping.findIndex(x => x.id === sm[1]);
    if (i < 0) return send(res, 404, { code: 'not_found' });
    if (req.method === 'PATCH') { const b = await readBody(req); const cur = plan.shopping[i]; if ('done' in b) cur.done = !!b.done; if ('n' in b) cur.n = str(b.n, 160); if ('a' in b) cur.a = str(b.a, 60); persistPlan(); return send(res, 200, { id: cur.id }); }
    if (req.method === 'DELETE') { plan.shopping.splice(i, 1); persistPlan(); return send(res, 200, { id: sm[1] }); }
  }
  const wm = /^\/api\/week\/(\d{4}-\d{2}-\d{2})$/.exec(p);
  if (wm && req.method === 'PUT') {
    const body = await readBody(req);
    const list = (Array.isArray(body) ? body : []).slice(0, 12).map(weekEntry).filter(e => e.rid || e.txt.trim());
    if (list.length) plan.week[wm[1]] = list; else delete plan.week[wm[1]];
    persistPlan();
    return send(res, 200, { ok: true });
  }
  // Fotos
  if (p === '/api/photos' && req.method === 'POST') {
    const body = await readBody(req);
    const m = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(body.data || '');
    if (!m) return send(res, 400, { code: 'bad_image' });
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 8 * 1024 * 1024) return send(res, 413, { code: 'too_large' });
    fs.mkdirSync(PHOTO_DIR, { recursive: true });
    const f = `${newId()}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
    fs.writeFileSync(path.join(PHOTO_DIR, f), buf);
    return send(res, 201, { f });
  }
  const pm = /^\/api\/photos\/([^/]+)$/.exec(p);
  if (pm) {
    if (!PHOTO_RE.test(pm[1])) return send(res, 400, { code: 'bad_name' });
    const file = path.join(PHOTO_DIR, pm[1]);
    if (req.method === 'DELETE') { try { fs.unlinkSync(file); } catch {} return send(res, 200, { ok: true }); }
    if (req.method === 'GET') {
      return fs.stat(file, (err, st) => {
        if (err || !st.isFile()) return send(res, 404, { code: 'not_found' });
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'image/jpeg', 'Content-Length': st.size, 'Cache-Control': 'public, max-age=31536000, immutable' });
        fs.createReadStream(file).pipe(res);
      });
    }
  }
  // Rezept von einer Internetadresse (schema.org-Daten der Seite, ohne Claude)
  // Das Rezeptbild wird heruntergeladen und als erstes eigenes Foto abgelegt (kein Hotlink).
  if (p === '/api/import-url' && req.method === 'POST') {
    const out = await importUrl((await readBody(req)).url);
    for (const r of out.recipes.slice(0, 3)) {
      const img = r.image && await fetchImage(r.image);
      if (!img) continue;
      fs.mkdirSync(PHOTO_DIR, { recursive: true });
      const f = `${newId()}.${img.ext}`;
      fs.writeFileSync(path.join(PHOTO_DIR, f), img.buf);
      r.photo = f;
    }
    return send(res, 200, out);
  }
  if (p === '/api/recipes' && req.method === 'GET') return send(res, 200, [...recipes.values()]);
  if (p === '/api/recipes' && req.method === 'POST') {
    const body = await readBody(req);
    const list = Array.isArray(body) ? body : [body];
    const ids = list.map(r => { let id = r?.id && !recipes.has(r.id) ? String(r.id) : newId(); recipes.set(id, { ...clean(r), id }); return id; });
    persist(); broadcast();
    return send(res, 201, Array.isArray(body) ? { ids } : { id: ids[0] });
  }
  const m = /^\/api\/recipes\/([\w-]{1,80})$/.exec(p);
  if (m) {
    const id = m[1], cur = recipes.get(id);
    if (req.method === 'GET') return cur ? send(res, 200, cur) : send(res, 404, { code: 'not_found' });
    if (req.method === 'PUT') { recipes.set(id, { ...clean(await readBody(req)), id }); persist(); broadcast(); return send(res, 200, { id }); }
    if (req.method === 'PATCH') { if (!cur) return send(res, 404, { code: 'not_found' }); recipes.set(id, { ...cur, ...clean(await readBody(req)), id }); persist(); broadcast(); return send(res, 200, { id }); }
    if (req.method === 'DELETE') {
      if (cur && TRASH_DAYS) { trash.set(id, { ...cur, id, deletedAt: Date.now() }); persistTrash(); }
      recipes.delete(id); persist(); broadcast();
      if (cur && !TRASH_DAYS) dropPhotos(cur);
      return send(res, 200, { id, trash: !!(cur && TRASH_DAYS) });
    }
  }
  if (p === '/api/trash' && req.method === 'GET') {
    purgeTrash();
    return send(res, 200, { days: TRASH_DAYS, items: [...trash.values()].sort((a, b) => b.deletedAt - a.deletedAt) });
  }
  if (p === '/api/trash' && req.method === 'DELETE') { const all = [...trash.values()]; trash.clear(); all.forEach(dropPhotos); persistTrash(); broadcast(); return send(res, 200, { count: 0 }); }
  const t = /^\/api\/trash\/([\w-]{1,80})(\/restore)?$/.exec(p);
  if (t) {
    const id = t[1], item = trash.get(id);
    if (!item) return send(res, 404, { code: 'not_found' });
    if (t[2] && req.method === 'POST') {
      const { deletedAt, ...r } = item;
      const nid = recipes.has(id) ? newId() : id;
      recipes.set(nid, { ...r, id: nid }); trash.delete(id);
      persist(); persistTrash(); broadcast();
      return send(res, 200, { id: nid });
    }
    if (!t[2] && req.method === 'DELETE') { trash.delete(id); dropPhotos(item); persistTrash(); broadcast(); return send(res, 200, { id }); }
  }
  send(res, 404, { code: 'not_found' });
}

function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const file = path.join(PUBLIC_DIR, path.normalize(rel));
  if (!file.startsWith(PUBLIC_DIR)) return send(res, 403, 'Forbidden', 'text/plain');
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'Nicht gefunden', 'text/plain; charset=utf-8');
    // Die Seite bekommt ihre Version eingebaut. So merkt auch eine alte, vom
    // Homescreen wiederhergestellte Seite, dass der Server neuer ist.
    if (rel === '/index.html') {
      return fs.readFile(file, 'utf8', (e, html) => e ? send(res, 500, 'Fehler', 'text/plain')
        : send(res, 200, html.replaceAll('__NNZ_VERSION__', VERSION).replaceAll('__NNZ_BUILD__', BUILD), MIME['.html']));
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': rel.startsWith('/vendor/') ? 'public, max-age=604800' : 'no-cache' });
    fs.createReadStream(file).pipe(res);
  });
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/health') return send(res, 200, { ok: true });
  if (!authorized(req)) { res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="NomNomZilla", charset="UTF-8"' }); return res.end('Anmeldung erforderlich'); }
  try {
    if (url.pathname.startsWith('/api/')) await api(req, res, url);
    else serveStatic(req, res, url);
  } catch (e) {
    console.error(e.message);
    if (!res.headersSent) send(res, e.status || 500, { code: e.code || 'error', message: e.message });
  }
}).listen(PORT, () => console.log(`NomNomZilla ${VERSION} (${BUILD}) läuft auf Port ${PORT}${APP_PASSWORD ? ' (mit Passwort)' : ''}${API_KEY ? `, Import mit ${MODEL}` : ', Import aus (kein ANTHROPIC_API_KEY)'}`));

for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => process.exit(0));
