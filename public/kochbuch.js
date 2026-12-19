// NomNomZilla – Familienkochbuch als ein PDF: Deckblatt, Inhaltsverzeichnis nach Kategorie, alle Rezeptkarten.
// Läuft komplett offline mit den mitgelieferten Bibliotheken (html2canvas, jsPDF) und Schriften.
// Die Rezeptdaten stecken wie beim Kartenexport in den PDF-Metadaten, das Kochbuch lässt sich also wieder importieren.
// index.html übergibt die Kartenfunktionen (cardHTML, ill, COLORS, CATS …) beim Aufruf.
(function (g) {
  'use strict';
  const W = 794, H = 1123, MM = 210 / W; // A4 in CSS-Pixeln, Umrechnung px → mm
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const OTHER = 'Weitere Rezepte';

  const css = `
.kb{width:${W}px;height:${H}px;background:#FFFDF8;color:#2A2320;font-family:Inter,system-ui,sans-serif;position:relative;box-sizing:border-box;overflow:hidden}
.kb *{box-sizing:border-box}
.kb-cov{display:flex;flex-direction:column}
.kb-cov .kb-top{background:var(--c);padding:92px 72px 64px;flex:none}
.kb-cov small{display:block;font-size:13px;font-weight:600;letter-spacing:.2em;text-transform:uppercase;margin-bottom:22px}
.kb-cov h1{font-family:"Bricolage Grotesque",Inter,sans-serif;font-weight:800;font-size:76px;line-height:1;letter-spacing:-.015em;margin:0}
.kb-cov .ded{font-size:22px;line-height:1.45;margin:28px 0 0;max-width:30em}
.kb-cov .kb-ills{flex:1;display:grid;grid-template-columns:repeat(3,1fr);gap:18px 26px;padding:56px 92px 30px;align-content:center}
.kb-cov .kb-ills svg{width:100%;height:auto}
.kb-cov .kb-foot{display:flex;justify-content:space-between;align-items:flex-end;margin:0 72px;padding:20px 0 56px;border-top:2px solid #2A2320;font-size:15px}
.kb-cov .kb-foot b{font-family:"Bricolage Grotesque",Inter,sans-serif;font-size:24px;font-weight:800}
.kb-toc{padding:72px 84px 70px}
.kb-toc h2{font-family:"Bricolage Grotesque",Inter,sans-serif;font-weight:800;font-size:48px;margin:0 0 26px;letter-spacing:-.01em}
.kb-toc h2.more{font-size:26px;margin-bottom:14px;color:#6b5f55}
.kb-toc h3{display:flex;align-items:center;gap:12px;font-family:"Bricolage Grotesque",Inter,sans-serif;font-weight:800;font-size:23px;margin:24px 0 6px;padding-bottom:6px;border-bottom:2px solid #2A2320}
.kb-toc h3 i{width:16px;height:16px;border-radius:50%;background:var(--c);flex:none}
.kb-toc h3 span{margin-left:auto;font-family:Inter,sans-serif;font-size:13px;font-weight:600;color:#6b5f55}
.kb-toc .kb-r{display:flex;align-items:baseline;gap:8px;font-size:16px;line-height:1.5;padding:4px 0}
.kb-toc .kb-r .kb-t{flex:none;max-width:85%}
.kb-toc .kb-r .kb-t small{color:#6b5f55;font-size:13px;margin-left:6px}
.kb-toc .kb-r .kb-d{flex:1;border-bottom:2px dotted #c9bcae;transform:translateY(-4px)}
.kb-toc .kb-r b{flex:none;font-weight:700;min-width:2ch;text-align:right}
.kb-pg{position:absolute;bottom:22px;left:0;right:0;text-align:center;font-size:12px;letter-spacing:.08em;color:#6b5f55}`;

  // Kategorien in der Reihenfolge der App, unbekannte alphabetisch dahinter, ohne Kategorie ganz am Ende
  function groups(list, cats) {
    const m = new Map();
    for (const r of list) { const c = (r.category || '').trim() || OTHER; if (!m.has(c)) m.set(c, []); m.get(c).push(r); }
    const rank = c => { const i = cats.indexOf(c); return c === OTHER ? 1e4 : i < 0 ? 1e3 : i; };
    return [...m.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0], 'de'))
      .map(([name, rs]) => ({ name, recipes: rs.slice().sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'de')) }));
  }

  function coverHTML(o, list, d) {
    // bis zu sechs Illustrationen in den Farben der Rezepte, möglichst verschiedene
    const seen = new Set(), pick = [];
    for (const r of list) { const k = (r.icon || 'topf') + '|' + (r.color || ''); if (!seen.has(k)) { seen.add(k); pick.push(r); } if (pick.length === 6) break; }
    for (const r of list) { if (pick.length >= 6) break; if (!pick.includes(r)) pick.push(r); }
    const ills = pick.map(r => `<svg viewBox="0 0 160 120">${d.ill(r.icon, d.col(r)[1])}</svg>`).join('');
    const cats = new Set(list.map(r => r.category).filter(Boolean)).size;
    return `<div class="kb kb-cov" style="--c:${d.COLORS[o.color]?.[0] || '#F2A68F'}"><div class="kb-top"><small>Kochbuch</small><h1>${esc(o.title)}</h1>${o.dedication ? `<p class="ded">${esc(o.dedication)}</p>` : ''}</div>
<div class="kb-ills">${ills}</div>
<div class="kb-foot"><div><b>${list.length} Rezepte</b><br>${cats ? `in ${cats} Kategorie${cats > 1 ? 'n' : ''}` : ''}</div><div style="text-align:right">${esc(o.date)}<br>NomNomZilla</div></div></div>`;
  }

  // Inhaltsverzeichnis auf so viele Seiten verteilen wie nötig; Kategorie-Überschrift nie allein am Seitenende
  function tocPages(gs, host, d) {
    const pages = [];
    const page = first => { const p = document.createElement('div'); p.className = 'kb kb-toc'; p.innerHTML = first ? '<h2>Inhalt</h2>' : '<h2 class="more">Inhalt (Fortsetzung)</h2>'; host.append(p); pages.push(p); return p; };
    let p = page(true);
    const over = () => { const l = p.lastElementChild; return l.offsetTop + l.offsetHeight > H - 80; };
    for (const gr of gs) {
      const h = document.createElement('h3');
      const c = d.COLORS[gr.recipes.find(r => d.COLORS[r.color])?.color]?.[0] || '#E7DED3';
      h.innerHTML = `<i style="--c:${c}"></i>${esc(gr.name)}<span>${gr.recipes.length}</span>`;
      p.append(h);
      gr.recipes.forEach((r, k) => {
        const row = document.createElement('div'); row.className = 'kb-r';
        row.innerHTML = `<span class="kb-t">${esc(r.title || 'Ohne Titel')}${r.subtitle && String(r.subtitle).length < 40 ? `<small>${esc(r.subtitle)}</small>` : ''}</span><span class="kb-d"></span><b>000</b>`;
        row._r = r; p.append(row);
        if (over()) {
          row.remove();
          const moveH = k === 0; if (moveH) h.remove();
          p = page(false); if (moveH) p.append(h); else { const h2 = h.cloneNode(true); h2.querySelector('span').textContent = 'Fortsetzung'; p.append(h2); }
          p.append(row);
        }
      });
    }
    return pages;
  }

  async function make(o, list, d) {
    const { jsPDF } = g.jspdf;
    const host = d.host;
    const style = document.createElement('style'); style.textContent = css; document.head.append(style);
    const gs = groups(list, d.CATS);
    const ordered = gs.flatMap(x => x.recipes);
    try {
      await document.fonts.ready;
      host.innerHTML = '';
      const tocs = tocPages(gs, host, d);
      const start = 2 + tocs.length; // Seite 1 Deckblatt, dann Inhalt, dann Karten
      const pageOf = new Map(ordered.map((r, i) => [r, start + i]));
      // Seitenzahlen eintragen und Link-Flächen für das klickbare Inhaltsverzeichnis merken
      const links = tocs.map(p => { const base = p.getBoundingClientRect(); return [...p.querySelectorAll('.kb-r')].map(row => { row.querySelector('b').textContent = pageOf.get(row._r); const b = row.getBoundingClientRect(); return { x: (b.left - base.left) * MM, y: (b.top - base.top) * MM, w: b.width * MM, h: b.height * MM, page: pageOf.get(row._r) }; }); });
      tocs.forEach((p, i) => { const n = document.createElement('div'); n.className = 'kb-pg'; n.textContent = 2 + i; p.append(n); });
      const total = start - 1 + ordered.length;
      const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
      try { pdf.setProperties({ title: o.title, subject: 'NomNomZilla-Kochbuch', creator: 'NomNomZilla', keywords: g.NNZCard.pack(ordered.map((r, i) => r.original ? { ...r, origPage: start + i } : r)) }); } catch (e) {}
      const shot = async el => { const cv = await g.html2canvas(el, { scale: 2, backgroundColor: '#FFFDF8', scrollX: 0, scrollY: 0, logging: false, width: W, height: H, windowWidth: W }); return cv; };
      const put = (cv, first) => { if (!first) pdf.addPage(); const ratio = cv.height / cv.width; let w = 210, h = 210 * ratio, x = 0; if (h > 297) { h = 297; w = 297 / ratio; x = (210 - w) / 2; } pdf.addImage(cv.toDataURL('image/jpeg', .9), 'JPEG', x, 0, w, h, undefined, 'FAST'); };
      // Deckblatt
      const cov = document.createElement('div'); cov.innerHTML = coverHTML(o, ordered, d); const covEl = cov.firstElementChild;
      for (const p of tocs) p.remove(); host.append(covEl);
      d.progress(1, total); put(await shot(covEl), true); covEl.remove();
      // Inhalt
      for (let i = 0; i < tocs.length; i++) {
        if (d.cancelled()) return null;
        host.append(tocs[i]); d.progress(2 + i, total); put(await shot(tocs[i])); tocs[i].remove();
        for (const l of links[i]) pdf.link(l.x, l.y, l.w, l.h, { pageNumber: l.page });
      }
      // Karten
      const outline = pdf.outline;
      const inh = outline?.add(null, 'Inhalt', { pageNumber: 2 });
      let n = start;
      for (const gr of gs) {
        const parent = outline?.add(null, gr.name, { pageNumber: n });
        for (const r of gr.recipes) {
          if (d.cancelled()) return null;
          d.progress(n, total);
          let cv;
          // html2canvas stolpert selten beim Zerlegen von Text (IndexSizeError); ein zweiter Versuch klappt dann
          for (let t = 0; !cv; t++) {
            try { cv = await d.canvasFor(r, `<div class="kb-pg">${n}</div>`); }
            catch (e) { if (t >= 2) { e.recipe = r.title; throw e; } console.warn('Karte erneut zeichnen:', r.title, e); await new Promise(res => setTimeout(res, 50)); }
          }
          put(cv);
          outline?.add(parent, r.title || 'Ohne Titel', { pageNumber: n });
          n++;
          await new Promise(res => setTimeout(res, 0)); // Oberfläche zwischendurch atmen lassen
        }
      }
      void inh;
      return pdf.output('blob');
    } finally { host.innerHTML = ''; style.remove(); }
  }

  g.NNZBook = { make, groups };
})(typeof window !== 'undefined' ? window : globalThis);
