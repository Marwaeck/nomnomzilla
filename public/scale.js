// Portionen umrechnen.
// Liest die Grundmenge aus „Menge“ („ca. 4 Portionen“, „2 Pizzen“, „1 Blech“) und
// rechnet die Zahlen in der Mengenspalte der Zutaten um. Gramm und Milliliter werden
// sinnvoll gerundet, Löffel, Stück und Co. auf Viertel und Drittel.
(() => {
  const FR = { '½': .5, '¼': .25, '¾': .75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': .125 };
  // Eine Zahl: „1 ½“, „1½“, „½“, „1/2“, „2,5“, „200“
  const NUM = /(\d+(?:[.,]\d+)?)?\s?([½¼¾⅓⅔⅛])|(\d+)\s?\/\s?(\d+)|(\d+(?:[.,]\d+)?)/g;
  const val = m => m[2] ? (m[1] ? parseFloat(m[1].replace(',', '.')) : 0) + FR[m[2]] : m[3] ? +m[3] / +m[4] : parseFloat(m[5].replace(',', '.'));

  // Grundmenge aus dem Mengen-Text, z. B. „ca. 4 Portionen“ → 4, „4–6 Personen“ → 4
  function base(servings) {
    NUM.lastIndex = 0;
    const m = NUM.exec(String(servings || ''));
    const n = m ? val(m) : 0;
    return n > 0 && n < 1000 ? n : 0;
  }
  const comma = n => String(n).replace('.', ',');
  function fmt(v, metric) {
    if (metric) {
      if (v >= 250) return String(Math.round(v / 10) * 10);
      if (v >= 50) return String(Math.round(v / 5) * 5);
      if (v >= 10) return String(Math.round(v));
      return comma(Math.round(v * 10) / 10);
    }
    if (v >= 10) return String(Math.round(v));
    const whole = Math.floor(v), rest = v - whole;
    const opts = [[0, ''], [.25, '¼'], [1 / 3, '⅓'], [.5, '½'], [2 / 3, '⅔'], [.75, '¾'], [1, '']];
    let best = opts[0]; for (const o of opts) if (Math.abs(o[0] - rest) < Math.abs(best[0] - rest)) best = o;
    const w = whole + (best[0] === 1 ? 1 : 0);
    if (!best[1]) return String(w || (v > 0 ? '¼' : '0'));
    return w ? `${w} ${best[1]}` : best[1];
  }
  const METRIC_AFTER = /^\s*(?:[–-]\s*[\d.,½¼¾⅓⅔⅛/\s]+)?(?:g|kg|mg|ml|l|cl|dl)\b/i;
  function scaleAmount(a, f) {
    a = String(a || '');
    if (!a || f === 1) return a;
    NUM.lastIndex = 0;
    return a.replace(NUM, (...m) => {
      const v = val(m), at = m[6], rest = a.slice(at + m[0].length);
      // Gramm & Co. direkt hinter der Zahl (oder hinter einer Spanne wie „200–250 g“)
      const metric = METRIC_AFTER.test(rest);
      return Number.isFinite(v) ? fmt(v * f, metric) : m[0];
    });
  }
  // Text der Menge mit neuer Zahl: „ca. 4 Portionen“ → „ca. 6 Portionen“
  function scaleServings(s, target) {
    NUM.lastIndex = 0;
    let done = false;
    return String(s || '').replace(NUM, m0 => { if (done) return m0; done = true; return comma(target); });
  }
  // Rezept-Kopie für eine neue Portionenzahl (target) oder einen Faktor (wenn keine Grundmenge)
  function scaleRecipe(r, target) {
    const b = base(r.servings);
    const f = b ? target / b : target;
    if (!f || f === 1) return r;
    return {
      ...r,
      servings: b ? scaleServings(r.servings, target) : `${r.servings ? r.servings + ' ' : ''}× ${comma(f)}`.trim(),
      ingredients: (r.ingredients || []).map(i => ({ ...i, a: scaleAmount(i.a, f) }))
    };
  }
  window.NNZScale = { base, scaleAmount, scaleRecipe, fmt };
})();
