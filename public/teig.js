// Teig-Erinnerung: „Pizza am Samstag um 19 Uhr“ → wann muss der Teig angesetzt werden?
// Rechnet rückwärts (Essenszeit − Arbeits-/Backzeit − Teigzeit) und legt die Termine
// als .ics-Datei ab, die das Handy direkt in den Kalender übernimmt. Kein Server nötig.
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const TAGE = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  const MIN = 6e4;
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const dur = m => { m = Math.round(+m); if (!(m > 0)) return ''; const h = Math.floor(m / 60), r = m % 60; return h ? `${h} Std.${r ? ` ${r} Min.` : ''}` : `${m} Min.`; };
  const store = {
    get(k, d) { try { return localStorage.getItem(k) || d; } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }
  };

  // „Fr, 11.12. um 19:00“, mit „heute“/„morgen“, wo es passt
  function when(d, abs) {
    const t0 = new Date(); t0.setHours(0, 0, 0, 0);
    const d0 = new Date(d); d0.setHours(0, 0, 0, 0);
    const diff = Math.round((d0 - t0) / 864e5);
    const day = abs ? `${TAGE[d.getDay()]}, ${d.getDate()}.${d.getMonth() + 1}.` : diff === 0 ? 'heute' : diff === 1 ? 'morgen' : diff === -1 ? 'gestern' : `${TAGE[d.getDay()]}, ${d.getDate()}.${d.getMonth() + 1}.`;
    return `${day} um ${hm(d)} Uhr`;
  }
  const at = (date, time) => { const [y, mo, da] = date.split('-').map(Number), [h, mi] = time.split(':').map(Number); return new Date(y, mo - 1, da, h || 0, mi || 0); };

  // Plan: Teig ansetzen → (Teigzeit) → loslegen → (Arbeits-/Backzeit) → essen
  function plan(r, eat) {
    const cook = +r.minutes > 0 ? +r.minutes : 0, dough = +r.doughMinutes > 0 ? +r.doughMinutes : 0;
    const go = new Date(eat - cook * MIN), start = new Date(go - dough * MIN);
    return { eat, go, start, cook, dough };
  }
  // Erster Tag ab heute, an dem es zur Wunschzeit noch klappt
  function firstDate(r, time) {
    const d = new Date();
    for (let i = 0; i < 10; i++) { const s = ymd(d); if (plan(r, at(s, time)).start > Date.now() + 5 * MIN) return s; d.setDate(d.getDate() + 1); }
    return ymd(new Date());
  }

  /* ---------- Kalenderdatei ---------- */
  const icsTime = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const icsText = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  // Zeilen nach RFC 5545 bei 75 Bytes falten
  function fold(line) {
    const out = []; let cur = '', bytes = 0;
    for (const ch of line) {
      const b = new TextEncoder().encode(ch).length;
      if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; }
      cur += ch; bytes += b;
    }
    out.push(cur);
    return out.join('\r\n ');
  }
  function event({ uid, start, minutes, title, text, alarm }) {
    return ['BEGIN:VEVENT', `UID:${uid}`, `DTSTAMP:${icsTime(new Date())}`, `DTSTART:${icsTime(start)}`, `DTEND:${icsTime(new Date(+start + minutes * MIN))}`,
      `SUMMARY:${icsText(title)}`, `DESCRIPTION:${icsText(text)}`,
      ...(alarm != null ? ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(title)}`, `TRIGGER:-PT${alarm}M`, 'END:VALARM'] : []),
      'END:VEVENT'];
  }
  function ics(r, p, oven) {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const ings = (r.ingredients || []).filter(i => i && (i.n || i.a)).map(i => `• ${[i.a, i.n].filter(Boolean).join(' ')}`).join('\n');
    const base = `${r.title}\nGegessen wird ${when(p.eat, true)}.` + (ings ? `\n\nZutaten:\n${ings}` : '') + '\n\nAus NomNomZilla';
    const ev = [...event({ uid: `teig-${id}@nomnomzilla`, start: p.start, minutes: 30, title: `Teig ansetzen: ${r.title}`, text: `Teigzeit: ${dur(p.dough)}\n` + base, alarm: 10 })];
    if (oven && p.cook) ev.push(...event({ uid: `los-${id}@nomnomzilla`, start: p.go, minutes: p.cook, title: `Loslegen: ${r.title}`, text: `Jetzt geht es los, ca. ${dur(p.cook)} bis zum Essen.\n` + base, alarm: 15 }));
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//NomNomZilla//Teig-Erinnerung//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...ev, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
  }
  function download(name, text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  const slug = s => String(s || 'rezept').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'rezept';

  /* ---------- Oberfläche ---------- */
  const css = `
.tg h2{font-size:clamp(26px,5vw,32px);margin:0 0 4px;padding-right:48px}
.tg-in{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:16px 0 4px}
.tg-in label{display:flex;flex-direction:column;gap:6px;font-weight:600}
.tg-in input{height:52px;border:1.5px solid var(--line);background:var(--panel);color:var(--ink);border-radius:12px;padding:0 12px;font-size:18px;font-family:inherit}
.tg-tl{list-style:none;margin:18px 0 0;padding:0;border-left:3px solid var(--line);margin-left:9px}
.tg-tl li{position:relative;padding:0 0 16px 22px;line-height:1.35}
.tg-tl li::before{content:"";position:absolute;left:-10px;top:4px;width:15px;height:15px;border-radius:50%;background:var(--panel);border:3px solid var(--mute)}
.tg-tl li.k::before{background:#C9573A;border-color:#C9573A}
.tg-tl small{display:block;color:var(--mute);font-size:14px}
.tg-tl b{font-size:19px}
.tg-late{background:#F3DB8C;color:#2A2320;border-radius:10px;padding:10px 12px;font-size:15px;margin:12px 0 0}
.tg-late .b{margin-top:8px}
.tg-ck{display:flex;gap:10px;align-items:center;margin:10px 0 0;font-size:16px}.tg-ck input{width:22px;height:22px;accent-color:#2A2320}
.tg-acts{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px}
@media(max-width:600px){.tg-in{grid-template-columns:1fr}}
`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  let ov = null, rec = null;
  function sheet() {
    if (ov) return ov;
    ov = document.createElement('div');
    ov.className = 'ov'; ov.id = 'ovTeig'; ov.hidden = true;
    ov.innerHTML = `<div class="sheet narrow tg" role="dialog" aria-modal="true" aria-labelledby="tgTitle"><button class="x" type="button" data-close aria-label="Schließen">×</button><div class="tg-body"></div></div>`;
    ov.addEventListener('click', e => { if (e.target === ov || e.target.closest('[data-close]')) ov.hidden = true; });
    ov.addEventListener('input', update);
    ov.addEventListener('click', act);
    document.body.appendChild(ov);
    return ov;
  }
  function current() {
    const d = $('#tgDate', ov).value, t = $('#tgTime', ov).value;
    return d && t ? plan(rec, at(d, t)) : null;
  }
  function update() {
    const p = current(), out = $('#tgOut', ov), go = $('[data-tg=ics]', ov);
    if (!p) { out.innerHTML = ''; go.disabled = true; return; }
    store.set('nnz-teig-zeit', $('#tgTime', ov).value);
    const late = p.start < Date.now();
    go.disabled = false;
    let soon = '';
    if (late) {
      const e = new Date(Date.now() + (p.dough + p.cook) * MIN + 10 * MIN); e.setMinutes(Math.ceil(e.getMinutes() / 15) * 15, 0, 0);
      soon = `<p class="tg-late" role="status">Das wird zu knapp: Der Teig hätte schon ${when(p.start)} angesetzt werden müssen. Wenn du gleich anfängst, könnt ihr frühestens <b>${esc(when(e))}</b> essen.<br><button class="b s" type="button" data-tg="soon" data-d="${ymd(e)}" data-t="${hm(e)}">Diese Zeit nehmen</button></p>`;
    }
    out.innerHTML = `<ol class="tg-tl" aria-label="Ablauf">
      <li class="k"><small>Teig ansetzen</small><b>${esc(when(p.start))}</b><small>dann ${esc(dur(p.dough))} gehen lassen</small></li>
      ${p.cook ? `<li><small>Loslegen</small><b>${esc(when(p.go))}</b><small>ca. ${esc(dur(p.cook))} bis zum Essen</small></li>` : ''}
      <li><small>Essen</small><b>${esc(when(p.eat))}</b></li></ol>${soon}
      ${p.cook ? `<label class="tg-ck"><input type="checkbox" id="tgOven" ${store.get('nnz-teig-los', '1') === '1' ? 'checked' : ''}> Auch ans Loslegen erinnern</label>` : ''}`;
  }
  function act(e) {
    const b = e.target.closest('[data-tg]'); if (!b) return;
    if (b.dataset.tg === 'soon') { $('#tgDate', ov).value = b.dataset.d; $('#tgTime', ov).value = b.dataset.t; update(); return; }
    if (b.dataset.tg === 'ics') {
      const p = current(); if (!p) return;
      const oven = !!$('#tgOven', ov)?.checked; if ($('#tgOven', ov)) store.set('nnz-teig-los', oven ? '1' : '0');
      download(`teig-${slug(rec.title)}-${ymd(p.eat)}.ics`, ics(rec, p, oven));
      window.NNZApp?.toast?.('Kalenderdatei ist da. Öffnen und „Zum Kalender hinzufügen“ tippen.');
    }
  }
  // r: Rezept (gern schon umgerechnet), opts.date: 'JJJJ-MM-TT' als Vorschlag, z. B. aus dem Wochenplan
  function open(r, opts = {}) {
    if (!r || !(+r.doughMinutes > 0)) return;
    rec = r; sheet();
    const time = store.get('nnz-teig-zeit', '19:00');
    const date = opts.date && /^\d{4}-\d{2}-\d{2}$/.test(opts.date) ? opts.date : firstDate(r, time);
    $('.tg-body', ov).innerHTML = `<h2 id="tgTitle">Teig-Erinnerung</h2><p style="margin:0;color:var(--mute)">${esc(r.title)} · Teigzeit ${esc(dur(r.doughMinutes))}</p><p style="margin:4px 0 0;font-weight:600">Wann wollt ihr essen?</p>
      <div class="tg-in"><label>Tag<input type="date" id="tgDate" value="${esc(date)}"></label><label>Uhrzeit<input type="time" id="tgTime" value="${esc(time)}" step="900"></label></div>
      <div id="tgOut" aria-live="polite"></div>
      <div class="tg-acts"><button class="b" type="button" data-tg="ics">In den Kalender</button><button class="b o" type="button" data-close>Schließen</button></div>
      <p class="note">Lädt eine Kalenderdatei mit Erinnerung herunter. Auf dem Handy öffnen und übernehmen, dann meldet sich der Kalender rechtzeitig.</p>`;
    ov.hidden = false;
    update();
  }
  window.NNZTeig = { open, plan, ics };
})();
