// Maya-/Maria-Special in der Kopfzeile einer Rezeptkarte: node --test test/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseLabel } = require('../public/cardparse');
const CATS = ['Frühstück', 'Hauptgericht', 'Pasta', 'Dessert', 'Snack'];

for (const [label, special, category] of [
  ['REZEPTKARTE · MARIAS KÜCHE · DOLCI', 'Maria', 'Dessert'],
  ['REZEPTKARTE · MAYA SPEZIAL · NACHTISCH', 'Maya', 'Dessert'],
  ['REZEPTKARTE · DESSERT · MAYA-SPECIAL', 'Maya', 'Dessert'],
  ['REZEPTKARTE · MARIA-SPECIAL · PASTA', 'Maria', 'Pasta'],
  ['REZEPTKARTE · MAYA SPEZIAL', 'Maya', ''],
  ['REZEPTKARTE · PASTA · ONE POT', '', 'Pasta'],
]) {
  test(label, () => {
    const r = parseLabel(label, CATS, []);
    assert.equal(r.special, special);
    assert.equal(r.category, category);
  });
}
