// Sicherungen in der App.
// Der Server legt jeden Tag vor der ersten Änderung eine Sicherung an
// (/data/backups). Hier lassen sie sich ansehen, und man holt ein einzelnes
// Rezept oder den ganzen Stand zurück. Vor jedem Zurückholen sichert der
// Server den aktuellen Stand, das Zurückholen lässt sich also auch rückgängig machen.
(() => {
  const api = window.NNZBackups;
  if (!api) return;
  const $ = s => document.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const me = () => { try { return localStorage.getItem('nnz-me') || ''; } catch (_) { return ''; } };
  const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  const dateDe = d => { const [y, m, t] = d.split('-'); return `${WD[new Date(+y, m - 1, +t).getDay()]}, ${t}.${m}.${y}`; };
  const kb = n => n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  const STATE = { missing: ['fehlt heute', 'bk-miss'], changed: ['seitdem geändert', 'bk-chg'], same: ['unverändert', 'bk-same'] };

  const css = `
.bk-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.bk-list li{display:flex;gap:10px;align-items:center;flex-wrap:wrap;border:1.5px solid var(--line);border-radius:12px;padding:10px 12px;background:var(--panel)}
.bk-list li>div{flex:1 1 220px;min-width:0}
.bk-list b{display:block}
.bk-list small{color:var(--mute);font-size:13px}
.bk-tag{display:inline-block;font-size:12px;font-weight:600;border-radius:10px;padding:2px 8px;margin-left:6px;vertical-align:1px}
.bk-miss{background:light-dark(#fde2dc,#5a2a20)}.bk-chg{background:light-dark(#fff0c7,#4a3b18)}.bk-same{background:var(--line);color:var(--mute)}
.bk-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:0 0 14px}
.bk-bar .chip[aria-pressed=true]{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.bk-prev{flex-basis:100%;font-size:14px;border-top:1px solid var(--line);padding-top:8px;margin-top:4px}
.bk-prev ul,.bk-prev ol{margin:4px 0 8px;padding-left:20px}
.bk-all{margin-top:18px;padding-top:14px;border-top:1.5px solid var(--line)}
`;
  const ov = document.createElement('div');
  ov.className = 'ov'; ov.id = 'ovBak'; ov.hidden = true;
  ov.innerHTML = `<style>${css}</style><div class="sheet narrow" role="dialog" aria-modal="true" aria-labelledby="bkTitle"><button class="x" type="button" data-close aria-label="Schließen">×</button><div id="bk"></div></div>`;
  document.body.append(ov);
  const box = ov.querySelector('#bk');
  const close = () => { ov.hidden = true; };
  ov.addEventListener('click', e => { if (e.target === ov || e.target.closest('[data-close]')) close(); });
  let toastT;
  const toast = m => { const t = $('#toast'); if (!t) return; t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 3800); };

  let cur = null, filter = 'diff';

  async function showList() {
    cur = null;
    box.innerHTML = '<h2 id="bkTitle" style="font-size:30px;margin:0 0 8px">Sicherungen</h2><p class="note">Wird geladen …</p>';
    let data;
    try { data = await api.list(); } catch (_) { box.querySelector('.note').textContent = 'Die Sicherungen sind gerade nicht erreichbar.'; return; }
    const items = data.items || [];
    box.innerHTML = `<h2 id="bkTitle" style="font-size:30px;margin:0 0 8px">Sicherungen</h2>
      <p style="margin:0 0 14px">Jeden Tag mit Änderungen merkt sich der Server den Stand <b>vor</b> der ersten Änderung.
      ${data.keep ? `Die letzten ${data.keep} Tage bleiben liegen.` : '<b>Die automatische Sicherung ist ausgeschaltet</b> (BACKUP_KEEP=0).'}
      Wähle einen Tag, um einzelne Rezepte oder alles zurückzuholen.</p>
      ${items.length ? `<ul class="bk-list">${items.map(b => `<li><div><b>${b.kind === 'undo' ? `Vor dem Zurückholen am ${dateDe(b.date)}, ${b.time} Uhr` : `Stand vom ${dateDe(b.date)}`}</b>
        <small>${b.count} Rezept${b.count === 1 ? '' : 'e'} · ${kb(b.size)}</small></div><button class="b s" type="button" data-open="${esc(b.name)}">Ansehen</button></li>`).join('')}</ul>`
        : '<p class="empty" style="padding:12px 0">Noch keine Sicherung vorhanden. Die erste entsteht bei der ersten Änderung eines Tages.</p>'}
      <p class="note" style="margin-top:16px"><a href="api/backup" style="color:inherit">Aktuellen Stand als Datei herunterladen</a></p>`;
  }

  async function showBackup(name) {
    box.innerHTML = '<p class="note">Wird geladen …</p>';
    try { cur = await api.show(name); } catch (_) { box.innerHTML = '<p class="note">Diese Sicherung lässt sich nicht lesen.</p><button class="b s o" type="button" data-back>Zurück</button>'; return; }
    cur.label = (/^vor-/.test(name) ? 'Vor dem Zurückholen am ' : 'Stand vom ') + dateDe(name.match(/\d{4}-\d{2}-\d{2}/)[0]);
    renderBackup();
  }

  function renderBackup() {
    const it = cur.items, n = k => it.filter(x => x.state === k).length;
    const shown = (filter === 'diff' ? it.filter(x => x.state !== 'same') : it).slice().sort((a, b) => a.title.localeCompare(b.title, 'de'));
    const diff = n('missing') + n('changed');
    box.innerHTML = `<h2 id="bkTitle" style="font-size:28px;margin:0 0 6px">${esc(cur.label)}</h2>
      <p style="margin:0 0 12px">${cur.count} Rezepte in dieser Sicherung: ${n('missing')} ${n('missing') === 1 ? 'fehlt' : 'fehlen'} heute, ${n('changed')} ${n('changed') === 1 ? 'wurde' : 'wurden'} seitdem geändert${cur.added.length ? `, ${cur.added.length} sind seitdem neu dazugekommen` : ''}.</p>
      <div class="bk-bar"><button class="chip" type="button" data-back>← Alle Sicherungen</button>
        <button class="chip" type="button" data-f="diff" aria-pressed="${filter === 'diff'}">Nur Unterschiede (${diff})</button>
        <button class="chip" type="button" data-f="all" aria-pressed="${filter === 'all'}">Alle (${it.length})</button></div>
      ${shown.length ? `<ul class="bk-list">${shown.map(r => `<li data-id="${esc(r.id)}"><div><b>${esc(r.title)}<span class="bk-tag ${STATE[r.state][1]}">${STATE[r.state][0]}</span></b>
        <small>${esc(r.category || '')}${r.updatedAt ? ` · zuletzt bearbeitet ${new Date(r.updatedAt).toLocaleDateString('de-DE')}${r.updatedBy && r.updatedBy !== 'familie' ? ' von ' + esc(r.updatedBy) : ''}` : ''}</small></div>
        <button class="b s o" type="button" data-prev>Ansehen</button>${r.state === 'same' ? '' : `<button class="b s" type="button" data-one>Zurückholen</button>`}</li>`).join('')}</ul>`
        : '<p class="empty" style="padding:12px 0">Keine Unterschiede zum heutigen Stand.</p>'}
      <div class="bk-all"><b>Alles auf diesen Stand zurücksetzen</b>
        <p class="note" style="margin:4px 0 10px">Alle Rezepte werden so wie in dieser Sicherung.${cur.added.length ? ` Die ${cur.added.length} seitdem neuen Rezepte (${esc(cur.added.slice(0, 3).map(x => x.title).join(', '))}${cur.added.length > 3 ? ' …' : ''}) verschwinden dabei.` : ''} Der jetzige Stand wird vorher gesichert und lässt sich hier wieder zurückholen.</p>
        <button class="b s o" type="button" data-all${cur.count ? '' : ' disabled'}>Alles zurücksetzen</button></div>
      <p class="note" id="bkNote" aria-live="polite"></p>`;
  }

  async function preview(li) {
    const old = li.querySelector('.bk-prev'); if (old) { old.remove(); return; }
    const p = document.createElement('div'); p.className = 'bk-prev'; p.textContent = 'Wird geladen …'; li.append(p);
    try {
      const r = await api.recipe(cur.name, li.dataset.id);
      p.innerHTML = `${r.subtitle ? `<i>${esc(r.subtitle)}</i>` : ''}
        <b>Zutaten</b><ul>${(r.ingredients || []).map(i => `<li>${esc([i.a, i.n].filter(Boolean).join(' '))}</li>`).join('') || '<li>–</li>'}</ul>
        <b>Zubereitung</b><ol>${(r.steps || []).map(s => `<li>${s.t ? `<b>${esc(s.t)}</b> · ` : ''}${esc(s.x).replace(/\*\*(.+?)\*\*/g, '$1')}</li>`).join('') || '<li>–</li>'}</ol>${r.tip ? `<b>Tipp</b> ${esc(r.tip)}` : ''}`;
    } catch (_) { p.textContent = 'Konnte nicht geladen werden.'; }
  }

  async function restore(opts, msg) {
    const note = $('#bkNote'); if (note) note.textContent = 'Wird zurückgeholt …';
    try {
      const r = await api.restore(cur.name, { ...opts, by: me() });
      toast(msg(r.restored));
      await showBackup(cur.name);
    } catch (_) { if (note) note.textContent = 'Zurückholen hat nicht geklappt.'; }
  }

  box.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.open) return showBackup(t.dataset.open);
    if ('back' in t.dataset) return showList();
    if (t.dataset.f) { filter = t.dataset.f; return renderBackup(); }
    const li = t.closest('li[data-id]');
    if ('prev' in t.dataset && li) return preview(li);
    if ('one' in t.dataset && li) {
      const r = cur.items.find(x => x.id === li.dataset.id);
      if (r.state === 'changed' && !confirm(`„${r.title}“ wurde seitdem geändert. Die heutige Fassung wird durch die aus der Sicherung ersetzt. Weiter?`)) return;
      return restore({ ids: [r.id] }, () => `„${r.title}“ ist wieder da.`);
    }
    if ('all' in t.dataset) {
      if (!confirm(`Wirklich das ganze Rezeptbuch auf den ${cur.label.replace(/^Stand vom /, 'Stand vom ')} zurücksetzen? Der jetzige Stand wird vorher gesichert.`)) return;
      return restore({ all: true }, n => `Rezeptbuch zurückgesetzt, ${n} Rezepte.`);
    }
  });

  function setup() {
    const btn = $('#bakBtn'); if (!btn) return;
    // Nur anbieten, wenn der Server Sicherungen kennt (nicht in der Demo)
    fetch('api/config', { cache: 'no-store' }).then(r => r.json()).then(c => {
      if (!c?.backups) return;
      btn.hidden = false; const dl = $('#bakDl'); if (dl) dl.style.display = 'none';
    }).catch(() => {});
    btn.addEventListener('click', () => { filter = 'diff'; ov.hidden = false; showList(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup); else setup();
})();
