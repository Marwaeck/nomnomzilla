// Tests für den Import per Link: node --test test/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { extract, isoMinutes, splitIngredient, privateIp, pageText } = require('../recipeurl');

const page = ld => `<html><head><title>T</title><script type="application/ld+json">${typeof ld === 'string' ? ld : JSON.stringify(ld)}</script></head><body><p>Hallo</p></body></html>`;

test('Chefkoch-Aufbau: Text-Anleitung, Portion(en), P0DT…', () => {
  const [r] = extract(page({
    '@context': 'http://schema.org', '@type': 'Recipe', name: 'Kürbissuppe mit Ingwer',
    description: 'Kürbissuppe mit Ingwer &amp; Kokosmilch - Cremig und würzig.',
    recipeYield: '4 Portion(en)', totalTime: 'P0DT0H50M', prepTime: 'P0DT0H20M', cookTime: 'P0DT0H30M',
    recipeCategory: 'Suppe', recipeCuisine: 'Europa', keywords: ['Gemüse', 'Suppe', 'Herbst', 'einfach'],
    recipeIngredient: ['1 kg Kürbisfleisch (Hokkaido)', '2 Zehe/n Knoblauch', '1 Stück(e) Ingwer, ca. 3 cm', '400 ml Kokosmilch', '½ TL Kreuzkümmel', 'Salz und Pfeffer', '1 Zwiebel(n)'],
    recipeInstructions: 'Den Kürbis waschen und würfeln.\nZwiebel und Knoblauch andünsten.\n\nAlles pürieren und abschmecken.'
  }), 'https://www.chefkoch.de/rezepte/1/x.html');
  assert.equal(r.title, 'Kürbissuppe mit Ingwer');
  assert.equal(r.subtitle, 'Kürbissuppe mit Ingwer & Kokosmilch - Cremig und würzig.');
  assert.equal(r.servings, '4 Portionen');
  assert.equal(r.minutes, 50);
  assert.equal(r.category, 'Suppe');
  assert.deepEqual(r.tags, ['Suppe', 'Gemüse', 'Herbst', 'einfach']);
  assert.deepEqual(r.ingredients.slice(0, 2), [{ a: '1 kg', n: 'Kürbisfleisch (Hokkaido)' }, { a: '2 Zehe/n', n: 'Knoblauch' }]);
  assert.deepEqual(r.ingredients[4], { a: '½ TL', n: 'Kreuzkümmel' });
  assert.deepEqual(r.ingredients[5], { a: '', n: 'Salz und Pfeffer' });
  assert.deepEqual(r.ingredients[6], { a: '1', n: 'Zwiebel(n)' });
  assert.equal(r.steps.length, 3);
  assert.equal(r.steps[2].x, 'Alles pürieren und abschmecken.');
  assert.equal(r.sourceUrl, 'https://www.chefkoch.de/rezepte/1/x.html');
});

test('Blog mit @graph, HowToSection und HowToStep', () => {
  const [r] = extract(page({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebPage', name: 'Seite' },
      { '@type': ['Recipe'], name: 'Pizza Napoletana', recipeYield: ['4', '4 Pizzen'], prepTime: 'PT30M', cookTime: 'PT10M',
        keywords: 'Pizza, Hefeteig, italienisch', image: [{ '@type': 'ImageObject', url: 'https://x.de/p.jpg' }],
        recipeIngredient: ['1000 g Mehl Tipo 00', '650 ml Wasser', '3 g Hefe'],
        recipeInstructions: [
          { '@type': 'HowToSection', name: 'Teig', itemListElement: [
            { '@type': 'HowToStep', name: 'Alles verkneten', text: 'Mehl, Wasser und Hefe 10 Minuten kneten.' },
            { '@type': 'HowToStep', text: 'Den Teig <strong>24 Stunden</strong> im Kühlschrank reifen lassen.' }] },
          { '@type': 'HowToSection', name: 'Backen', itemListElement: [{ '@type': 'HowToStep', name: 'Bei 450 °C backen.', text: 'Bei 450 °C backen.' }] }
        ] }
    ]
  }), 'https://blog.example/pizza');
  assert.equal(r.title, 'Pizza Napoletana');
  assert.equal(r.servings, '4 Pizzen');
  assert.equal(r.minutes, 40);
  assert.deepEqual(r.tags, ['Pizza', 'Hefeteig', 'italienisch']);
  assert.equal(r.image, 'https://x.de/p.jpg');
  assert.deepEqual(r.steps, [
    { t: 'Teig', x: 'Mehl, Wasser und Hefe **10 Minuten** kneten.' },
    { t: '', x: 'Den Teig **24 Stunden** im Kühlschrank reifen lassen.' },
    { t: 'Backen', x: 'Bei 450 °C backen.' }
  ]);
});

test('Kaputtes JSON mit Zeilenumbruch und Komma am Ende, Rezept in mainEntity', () => {
  const raw = '{"@type":"WebPage","mainEntity":{"@type":"Recipe","name":"Gurkensalat","recipeIngredient":["1 Salatgurke","2 EL Essig",],"recipeInstructions":"Gurke hobeln.\nMit Essig mischen."}}';
  const [r] = extract(page(raw), 'https://a.b/');
  assert.equal(r.title, 'Gurkensalat');
  assert.equal(r.ingredients.length, 2);
});

test('Seite ohne Rezeptdaten liefert nichts', () => {
  assert.deepEqual(extract('<html><body>Kein Rezept</body></html>', 'https://a.b/'), []);
  assert.match(pageText('<html><script>x()</script><body><h1>Titel</h1><p>200 g Mehl</p></body></html>'), /Titel\n200 g Mehl/);
});

test('Hilfen', () => {
  assert.equal(require('../recipeurl').stepsOf('Ca. 5–10 Min. ruhen lassen, dann 1,5 Stunden backen.')[0].x, 'Ca. **5–10 Min.** ruhen lassen, dann **1,5 Stunden** backen.');
  assert.equal(isoMinutes('PT1H30M'), 90);
  assert.equal(isoMinutes('P1DT2H'), 1560);
  assert.equal(isoMinutes('PT0S'), null);
  assert.equal(isoMinutes('30 Minuten'), null);
  assert.deepEqual(splitIngredient('2-3 EL Olivenöl'), { a: '2-3 EL', n: 'Olivenöl' });
  assert.deepEqual(splitIngredient('1 Stück(e) Ingwer, ca. 3 cm'), { a: '1 Stück(e)', n: 'Ingwer, ca. 3 cm' });
  assert.deepEqual(splitIngredient('3 Scheibe/n Toast'), { a: '3 Scheibe/n', n: 'Toast' });
  assert.deepEqual(splitIngredient('1 Pck. Vanillezucker'), { a: '1 Pck.', n: 'Vanillezucker' });
  assert.deepEqual(splitIngredient('250g Butter'), { a: '250 g', n: 'Butter' });
  assert.deepEqual(splitIngredient('Petersilie nach Bedarf'), { a: 'nach Bedarf', n: 'Petersilie' });
  assert.deepEqual(splitIngredient('1 ½ TL Salz'), { a: '1 ½ TL', n: 'Salz' });
  for (const ip of ['127.0.0.1', '192.168.1.5', '10.0.0.1', '172.20.1.1', '::1', 'fd00::1', '::ffff:192.168.0.1', '169.254.1.1']) assert.ok(privateIp(ip), ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '2a00:1450::1']) assert.ok(!privateIp(ip), ip);
});
