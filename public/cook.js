// Kochmodus und Küchen-Timer.
// Kochmodus: ein Schritt pro Bildschirm in großer Schrift, Zutaten zum Abhaken,
// das Display bleibt an. Zeitangaben in den Schritten („10 Minuten köcheln“)
// lassen sich antippen und starten einen Timer. Die Timer laufen auch weiter,
// wenn der Kochmodus geschlossen oder die Seite neu geladen wird (localStorage),
// und gehören nur zu diesem Gerät.
(() => {
  const $ = s => document.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rich = v => esc(v).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } },
    set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} }
  };

  const css = `
.km{position:fixed;inset:0;z-index:35;background:var(--bg);color:var(--ink);display:flex;flex-direction:column;padding:env(safe-area-inset-top) env(safe-area-inset-right) 0 env(safe-area-inset-left)}
.km[hidden]{display:none}
.km-top{display:flex;gap:10px;align-items:center;padding:10px max(3vw,16px);border-bottom:1.5px solid var(--line)}
.km-top h2{flex:1;font-size:clamp(18px,2.6vw,24px);margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.km-top .b{height:44px}
.km-wake{font-size:13px;color:var(--mute);white-space:nowrap}
.km-prog{display:flex;gap:4px;padding:10px max(3vw,16px) 0}.km-prog i{height:6px;flex:1;border-radius:3px;background:var(--line)}.km-prog i.on{background:var(--ink)}
.km-main{flex:1;display:grid;grid-template-columns:1fr;overflow:hidden}
.km-side{display:none;overflow:auto;border-right:1.5px solid var(--line);padding:18px max(2vw,16px)}
.km-side h3{font-size:20px;margin:0 0 8px}
.km-stage{overflow:auto;padding:clamp(18px,4vw,48px) max(5vw,16px);touch-action:pan-y}
.km-num{font:700 15px Inter,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:var(--mute);margin:0 0 10px}
.km-step{font-size:calc(var(--ck,1)*clamp(24px,3.6vw,36px));line-height:1.45;margin:0;max-width:34em}
.km-step .st{display:block;font-family:"Bricolage Grotesque",Inter,sans-serif;font-weight:800;font-size:1.05em;margin-bottom:.3em}
.km-tm{all:unset;cursor:pointer;background:var(--band);color:#2A2320;border-radius:10px;padding:0 .25em;box-shadow:inset 0 -3px 0 rgba(42,35,32,.25);font-weight:700}
.km-tm:focus-visible{outline:3px solid #C9573A}
.km-tms{display:flex;gap:10px;flex-wrap:wrap;margin-top:28px}
.km-tms .b{height:56px;font-size:18px}
.km-ing{list-style:none;margin:0;padding:0;font-size:calc(var(--ck,1)*clamp(18px,2.2vw,22px))}
.km-ing li{border-bottom:1px solid var(--line)}
.km-ing li.grp{font-weight:800;padding:14px 0 6px;border:0}
.km-ing label{display:flex;gap:14px;align-items:flex-start;padding:12px 0;cursor:pointer;line-height:1.35}
.km-ing input{width:26px;height:26px;flex:none;margin-top:2px;accent-color:#2A2320}
.km-ing label>span{display:grid;grid-template-columns:5.5em 1fr;gap:0 .6em;flex:1}.km-ing b{font-weight:700}.km-ing span>span:only-child{grid-column:1/-1}
.km-ing input:checked+span{opacity:.55;text-decoration:line-through;color:var(--mute)}
.km-side .km-ing{font-size:16px}.km-side .km-ing label>span{grid-template-columns:4.8em 1fr}.km-side .km-ing label{padding:8px 0;gap:10px}.km-side .km-ing input{width:22px;height:22px}
.km-meta{display:flex;gap:10px 22px;flex-wrap:wrap;margin:0 0 18px;font-size:16px}.km-meta span{color:var(--mute)}.km-meta b{color:var(--ink)}
.km-tip{margin-top:22px;border:1.5px solid var(--ink);border-radius:12px;padding:14px 18px;font-size:calc(var(--ck,1)*18px);line-height:1.5;max-width:40em}
.km-done{text-align:center;padding-top:6vh}.km-done h3{font-size:clamp(34px,6vw,56px);margin:0 0 12px}.km-done .row{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:24px}
.km-nav{display:flex;gap:12px;padding:12px max(3vw,16px) max(12px,env(safe-area-inset-bottom));border-top:1.5px solid var(--line)}
.km-nav .b{flex:1;height:64px;font-size:20px}
.km-nav .b:disabled{opacity:.35;cursor:default}
.km.s2{--ck:1.2}.km.s3{--ck:1.45}
@media(max-width:600px){.km-wake{display:none}}
@media(min-width:900px){.km-main{grid-template-columns:minmax(260px,320px) 1fr}.km-side{display:block}}
.tmd{position:fixed;right:max(12px,env(safe-area-inset-right));bottom:max(12px,env(safe-area-inset-bottom));z-index:38;display:flex;flex-direction:column;gap:8px;align-items:flex-end;max-width:calc(100vw - 24px)}
.km:not([hidden])~.tmd{bottom:calc(100px + env(safe-area-inset-bottom))}
.tm{display:flex;gap:8px;align-items:center;background:var(--ink);color:var(--bg);border-radius:14px;padding:8px 8px 8px 14px;box-shadow:0 6px 20px rgba(0,0,0,.25);font-size:15px}
.tm .t{font:800 22px "Bricolage Grotesque",Inter,sans-serif;font-variant-numeric:tabular-nums;min-width:4.2em;text-align:right}
.tm .l{max-width:42vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tm button{height:40px;min-width:40px;border-radius:10px;border:1.5px solid var(--bg);background:transparent;color:var(--bg);font-weight:700;padding:0 10px}
.tm.ring{background:#C9573A;color:#fff}
@media(prefers-reduced-motion:no-preference){.tm.ring{animation:tmr 1s infinite}@keyframes tmr{50%{transform:scale(1.04)}}}
`;
  const styleEl = document.createElement('style'); styleEl.textContent = css; document.head.appendChild(styleEl);

  /* ---------- Zeitangaben finden ---------- */
  const WORDS = { ein: 1, eine: 1, einer: 1, einen: 1, zwei: 2, drei: 3, vier: 4, 'fünf': 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, 'zwölf': 12, 'fünfzehn': 15, zwanzig: 20, 'dreißig': 30, vierzig: 40 };
  const NUM = '(\\d+(?:[.,]\\d+)?(?:\\s?½)?|½|ein(?:e[rn]?)?|zwei|drei|vier|fünf(?:zehn)?|sechs|sieben|acht|neun|zehn|zwölf|zwanzig|dreißig|vierzig)';
  const UNIT = '(Sekunden|Sek\\.?|Minuten|Minute|Min\\.?|Stunden|Stunde|Std\\.?)';
  const RE = new RegExp(`(?<![\\wäöüß])(?:${NUM}\\s?(?:–|-|bis)\\s?)?${NUM}\\s?${UNIT}(?![\\wäöüß])|(?:einer?\\s)?(halben?\\sStunde|Viertelstunde|Dreiviertelstunde)(?![\\wäöüß])`, 'gi');
  const num = s => { s = String(s).toLowerCase().replace(',', '.'); if (WORDS[s] != null) return WORDS[s]; const h = s.includes('½'); const n = parseFloat(s.replace('½', '')) || 0; return n + (h ? .5 : 0); };
  function secsOf(m) {
    if (m[4]) return /drei/i.test(m[4]) ? 2700 : /viertel/i.test(m[4]) ? 900 : 1800;
    // Bei Spannen wie „8–10 Minuten“ zählt die kleinere Zahl: lieber früher nachsehen, +1 Min. geht immer.
    const n = num(m[1] || m[2]), u = m[3].toLowerCase();
    const f = u.startsWith('s') && !u.startsWith('st') ? 1 : u.startsWith('m') ? 60 : 3600;
    return Math.round(n * f);
  }
  const fmtDur = s => s >= 3600 ? `${String(Math.round(s / 36) / 100).replace('.', ',')} Std.` : s >= 60 ? `${Math.round(s / 60)} Min.` : `${s} Sek.`;
  // Liefert das HTML des Schritts mit antippbaren Zeitangaben und die Liste der Zeiten.
  function withTimers(text) {
    const found = [];
    const html = rich(text).replace(RE, (...a) => {
      const sec = secsOf(a);
      if (!sec || sec > 72 * 3600) return a[0];
      found.push(sec);
      return `<button type="button" class="km-tm" data-sec="${sec}" aria-label="Timer ${fmtDur(sec)} starten">⏱ ${a[0]}</button>`;
    });
    return { html, found: [...new Set(found)] };
  }

  /* ---------- Timer ---------- */
  const TKEY = 'nnz-timers';
  let timers = store.get(TKEY, []).filter(t => t && t.end && Date.now() - t.end < 6 * 3600e3);
  let actx = null, tick = null, lastBeep = 0;
  const dock = document.createElement('div'); dock.className = 'tmd'; dock.setAttribute('aria-live', 'polite');
  const save = () => store.set(TKEY, timers.length ? timers : null);
  function audio() {
    try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (_) {}
  }
  function beep() {
    if (!actx) return;
    const t0 = actx.currentTime;
    for (let i = 0; i < 3; i++) {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = 'sine'; o.frequency.value = 880; o.connect(g); g.connect(actx.destination);
      const s = t0 + i * .28; g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(.35, s + .02); g.gain.linearRampToValueAtTime(0, s + .2);
      o.start(s); o.stop(s + .22);
    }
  }
  const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
  function renderTimers() {
    if (!dock.isConnected) document.body.appendChild(dock);
    const now = Date.now();
    dock.innerHTML = timers.map(t => {
      const left = t.end - now, ring = left <= 0;
      return `<div class="tm${ring ? ' ring' : ''}" data-id="${t.id}"><span class="l">${esc(t.label)}</span><span class="t">${ring ? 'Fertig!' : clock(left)}</span>${ring ? '' : '<button type="button" data-t="plus" aria-label="Eine Minute mehr">+1</button>'}<button type="button" data-t="x" aria-label="${ring ? 'Alarm aus' : 'Timer abbrechen'}">${ring ? 'OK' : '×'}</button></div>`;
    }).join('');
    const ringing = timers.some(t => t.end <= now);
    if (ringing && now - lastBeep > 2500) { lastBeep = now; beep(); try { navigator.vibrate?.([300, 150, 300]); } catch (_) {} }
    if (!timers.length) { clearInterval(tick); tick = null; }
  }
  function startTick() { if (!tick) tick = setInterval(renderTimers, 500); renderTimers(); }
  function addTimer(sec, label) {
    audio();
    timers.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), label, end: Date.now() + sec * 1000 });
    save(); startTick();
  }
  dock.addEventListener('click', e => {
    const b = e.target.closest('[data-t]'); if (!b) return;
    const id = b.closest('.tm').dataset.id, t = timers.find(x => x.id === id); if (!t) return;
    audio();
    if (b.dataset.t === 'plus') t.end += 60e3;
    if (b.dataset.t === 'x') timers = timers.filter(x => x !== t);
    save(); renderTimers();
  });
  addEventListener('storage', e => { if (e.key === TKEY) { timers = store.get(TKEY, []); startTick(); } });

  /* ---------- Display anlassen ---------- */
  // Wake Lock gibt es nur über HTTPS (oder localhost). Im Heimnetz über http
  // hilft ein winziges, stummes Video in Endlosschleife, das die meisten
  // Handys wach hält.
  const VIDEO = 'data:video/mp4;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAMzbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAD6AAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAl10cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAD6AAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAABAAAAAQAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAA+gAAAAAAABAAAAAAHVbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAABAAAABAABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABgG1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAUBzdGJsAAAAuHN0c2QAAAAAAAAAAQAAAKhhdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAABAAEABIAAAASAAAAAAAAAABFUxhdmM2MC4zMS4xMDIgbGlieDI2NAAAAAAAAAAAAAAAGP//AAAALmF2Y0MBQsAK/+EAFmdCwArZHsBEAAADAAQAAAMACDxImSABAAVoy4PLIAAAABBwYXNwAAAAAQAAAAEAAAAUYnRydAAAAAAAAAVGAAAFRgAAABhzdHRzAAAAAAAAAAEAAAAEAABAAAAAABRzdHNzAAAAAAAAAAEAAAABAAAAHHN0c2MAAAAAAAAAAQAAAAEAAAAEAAAAAQAAACRzdHN6AAAAAAAAAAAAAAAEAAAChgAAAAoAAAAKAAAACQAAABRzdGNvAAAAAAAAAAEAAANjAAAAYnVkdGEAAABabWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAbWRpcmFwcGwAAAAAAAAAAAAAAAAtaWxzdAAAACWpdG9vAAAAHWRhdGEAAAABAAAAAExhdmY2MC4xNi4xMDAAAAAIZnJlZQAAAqttZGF0AAACcAYF//9s3EXpvebZSLeWLNgg2SPu73gyNjQgLSBjb3JlIDE2NCByMzEwOCAzMWUxOWY5IC0gSC4yNjQvTVBFRy00IEFWQyBjb2RlYyAtIENvcHlsZWZ0IDIwMDMtMjAyMyAtIGh0dHA6Ly93d3cudmlkZW9sYW4ub3JnL3gyNjQuaHRtbCAtIG9wdGlvbnM6IGNhYmFjPTAgcmVmPTMgZGVibG9jaz0xOjA6MCBhbmFseXNlPTB4MToweDExMSBtZT1oZXggc3VibWU9NyBwc3k9MSBwc3lfcmQ9MS4wMDowLjAwIG1peGVkX3JlZj0xIG1lX3JhbmdlPTE2IGNocm9tYV9tZT0xIHRyZWxsaXM9MSA4eDhkY3Q9MCBjcW09MCBkZWFkem9uZT0yMSwxMSBmYXN0X3Bza2lwPTEgY2hyb21hX3FwX29mZnNldD0tMiB0aHJlYWRzPTEgbG9va2FoZWFkX3RocmVhZHM9MSBzbGljZWRfdGhyZWFkcz0wIG5yPTAgZGVjaW1hdGU9MSBpbnRlcmxhY2VkPTAgYmx1cmF5X2NvbXBhdD0wIGNvbnN0cmFpbmVkX2ludHJhPTAgYmZyYW1lcz0wIHdlaWdodHA9MCBrZXlpbnQ9MjUwIGtleWludF9taW49MSBzY2VuZWN1dD00MCBpbnRyYV9yZWZyZXNoPTAgcmNfbG9va2FoZWFkPTQwIHJjPWNyZiBtYnRyZWU9MSBjcmY9MjMuMCBxY29tcD0wLjYwIHFwbWluPTAgcXBtYXg9NjkgcXBzdGVwPTQgaXBfcmF0aW89MS40MCBhcT0xOjEuMDAAgAAAAA5liIQF////D0UAAVefgAAAAAZBmjgL+oAAAAAGQZpUAt6gAAAABUGaYBX1';
  let lock = null, vid = null;
  async function wakeOn() {
    if ('wakeLock' in navigator && window.isSecureContext) {
      try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); return 'lock'; } catch (_) {}
    }
    try {
      if (!vid) { vid = document.createElement('video'); vid.src = VIDEO; vid.muted = true; vid.loop = true; vid.playsInline = true; vid.setAttribute('playsinline', ''); vid.setAttribute('aria-hidden', 'true'); vid.style.cssText = 'position:fixed;width:1px;height:1px;opacity:.01;pointer-events:none;left:0;bottom:0'; document.body.appendChild(vid); }
      await vid.play(); return 'video';
    } catch (_) { return null; }
  }
  function wakeOff() { try { lock?.release(); } catch (_) {} lock = null; vid?.pause(); }

  /* ---------- Kochmodus ---------- */
  const el = document.createElement('div');
  el.className = 'km'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'ckTitle');
  el.innerHTML = `<div class="km-top"><h2 id="ckTitle"></h2><span class="km-wake" id="ckWake"></span><button class="b o s" type="button" data-c="size" aria-label="Schrift größer oder kleiner">Aa</button><button class="b s" type="button" data-c="close">Beenden</button></div>
  <div class="km-prog" id="ckProg"></div>
  <div class="km-main"><aside class="km-side" aria-label="Zutaten"><h3>Zutaten</h3><ul class="km-ing" id="ckSide"></ul></aside><section class="km-stage" id="ckStage" aria-live="polite"></section></div>
  <div class="km-nav"><button class="b o" type="button" data-c="prev">← Zurück</button><button class="b" type="button" data-c="next">Weiter →</button></div>`;
  let cur = null, page = 0, checked = new Set(), onCooked = null;
  const SKEY = id => 'nnz-cook-' + id;
  const pages = () => (cur?.steps?.length || 0) + 2; // Zutaten, Schritte, Fertig
  const size = () => store.get('nnz-cook-size', 1);
  function ingHTML(r) {
    return (r.ingredients || []).map((i, k) => {
      const n = String(i.n || ''); if (!i.a && n === n.toUpperCase() && /[A-ZÄÖÜ]{3}/.test(n)) return `<li class="grp">${esc(i.n)}</li>`;
      return `<li><label><input type="checkbox" data-i="${k}" ${checked.has(k) ? 'checked' : ''}><span>${i.a ? `<b>${esc(i.a)}</b>` : ''}<span>${esc(i.n)}</span></span></label></li>`;
    }).join('');
  }
  const persist = () => cur && store.set(SKEY(cur.id), { page, checked: [...checked], at: Date.now() });
  function render() {
    const r = cur, n = pages(), steps = r.steps || [];
    page = Math.max(0, Math.min(page, n - 1));
    $('#ckTitle').textContent = r.title || 'Rezept';
    $('#ckProg').innerHTML = Array.from({ length: n }, (_, k) => `<i class="${k <= page ? 'on' : ''}"></i>`).join('');
    $('#ckSide').innerHTML = ingHTML(r);
    const st = $('#ckStage');
    if (page === 0) {
      const meta = [['Menge', r.servings], ['Zeit', r.minutes ? 'ca. ' + fmtDur(r.minutes * 60) : ''], ['Teigzeit', r.doughMinutes ? fmtDur(r.doughMinutes * 60) : ''], ['Kochgeschirr', r.cookware]].filter(x => x[1]);
      st.innerHTML = `<p class="km-num">Vorbereiten</p><h3 class="km-step" style="margin-bottom:14px"><span class="st">Zutaten bereitlegen</span></h3>
        ${meta.length ? `<p class="km-meta">${meta.map(([k, v]) => `<span>${k} <b>${esc(v)}</b></span>`).join('')}</p>` : ''}
        <ul class="km-ing">${ingHTML(r) || '<li style="padding:12px 0;color:var(--mute)">Keine Zutatenliste.</li>'}</ul>
        ${r.tip ? `<div class="km-tip"><b>Tipp:</b> ${rich(r.tip)}</div>` : ''}
        ${Array.isArray(r.notes) && r.notes.length ? `<div class="km-tip"><b>Eure Notizen:</b>${r.notes.map(n => `<div style="margin-top:6px">${esc(n.x)}${n.by ? ` <span style="color:var(--mute)">– ${esc(n.by)}</span>` : ''}</div>`).join('')}</div>` : ''}`;
    } else if (page <= steps.length) {
      const s = steps[page - 1], { html, found } = withTimers(s.x || '');
      st.innerHTML = `<p class="km-num">Schritt ${page} von ${steps.length}</p><p class="km-step">${s.t ? `<span class="st">${esc(s.t)}</span>` : ''}${html}</p>
        ${found.length ? `<div class="km-tms">${found.map(sec => `<button class="b" type="button" data-sec="${sec}">⏱ Timer ${fmtDur(sec)}</button>`).join('')}</div>` : ''}`;
    } else {
      st.innerHTML = `<div class="km-done"><h3>Fertig!</h3><p>Guten Appetit.</p><div class="row">${onCooked ? '<button class="b" type="button" data-c="cooked">Heute gekocht</button>' : ''}<button class="b o" type="button" data-c="close">Kochmodus beenden</button></div></div>`;
    }
    st.scrollTop = 0;
    const prev = el.querySelector('[data-c=prev]'), next = el.querySelector('[data-c=next]');
    prev.disabled = page === 0;
    next.disabled = page === n - 1;
    next.textContent = page === 0 ? 'Los geht’s →' : page === n - 2 ? 'Fertig →' : 'Weiter →';
    persist();
  }
  const go = d => { const p = page + d; if (p < 0 || p >= pages()) return; page = p; render(); };

  async function open(r, opts = {}) {
    if (!el.isConnected) document.body.insertBefore(el, dock.isConnected ? dock : null);
    if (!dock.isConnected) document.body.appendChild(dock);
    cur = r; onCooked = opts.onCooked || null;
    const saved = store.get(SKEY(r.id), null);
    const fresh = saved && Date.now() - saved.at < 12 * 3600e3;
    page = fresh ? saved.page : 0; checked = new Set(fresh ? saved.checked : []);
    el.classList.remove('s2', 's3'); if (size() > 1) el.classList.add('s' + size());
    el.hidden = false; document.documentElement.style.overflow = 'hidden';
    render();
    el.querySelector('[data-c=next]').focus();
    audio();
    const w = await wakeOn();
    $('#ckWake').textContent = w ? 'Display bleibt an' : '';
  }
  function close(done) {
    if (el.hidden) return;
    el.hidden = true; document.documentElement.style.overflow = '';
    wakeOff();
    if (done && cur) store.set(SKEY(cur.id), null);
  }
  el.addEventListener('click', async e => {
    const tb = e.target.closest('[data-sec]');
    if (tb) {
      const s = cur.steps?.[page - 1];
      addTimer(+tb.dataset.sec, `${s?.t || 'Schritt ' + page} · ${cur.title}`);
      return;
    }
    const c = e.target.closest('[data-c]')?.dataset.c;
    if (c === 'prev') go(-1);
    if (c === 'next') go(1);
    if (c === 'close') close(page === pages() - 1);
    if (c === 'size') { const s = size() % 3 + 1; store.set('nnz-cook-size', s); el.classList.remove('s2', 's3'); if (s > 1) el.classList.add('s' + s); }
    if (c === 'cooked' && onCooked) { const b = e.target.closest('button'); b.disabled = true; await onCooked(cur); close(true); }
  });
  el.addEventListener('change', e => {
    const i = e.target.dataset?.i; if (i == null) return;
    const k = +i; e.target.checked ? checked.add(k) : checked.delete(k);
    el.querySelectorAll(`input[data-i="${k}"]`).forEach(x => { x.checked = e.target.checked; });
    persist();
  });
  // Wischen nach links/rechts blättert
  let tx = null, ty = null;
  el.addEventListener('touchstart', e => { if (e.target.closest('.km-side')) return; tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', e => {
    if (tx == null) return; const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty; tx = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
  }, { passive: true });
  // Tastatur: Pfeile blättern, Esc beendet. Läuft vor den Tasten der übrigen App.
  addEventListener('keydown', e => {
    if (el.hidden) return;
    if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); close(false); }
    else if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(-1); }
  }, true);
  // Beim Wechsel in eine andere App gibt der Browser die Sperre frei, danach neu holen.
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !el.hidden && !lock) wakeOn(); });

  function init() { if (timers.length) startTick(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.NNZCook = { open, close, addTimer, withTimers };
})();
