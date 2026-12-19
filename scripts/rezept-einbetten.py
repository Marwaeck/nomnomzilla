#!/usr/bin/env python3
"""Rezeptdaten unsichtbar in eine PDF schreiben, damit NomNomZilla sie ohne Claude importiert.

Die Seite bleibt unverändert (z. B. Mayas Handschrift), nur die PDF-Metadaten (Stichwörter)
bekommen dasselbe Format wie ein NomNomZilla-Export: "NomNomZilla nnz1:<base64 JSON>".

  python3 scripts/rezept-einbetten.py karte.pdf rezept.json [ausgabe.pdf]

rezept.json: ein Rezept-Objekt oder eine Liste, Felder wie in der App
(title, subtitle, category, special, servings, minutes, ingredients [{a,n}], steps [{t,x}], tip,
color, icon, ratings {"Maya": {"stars": 5}}). Ohne ausgabe.pdf wird die Datei überschrieben.
Braucht: pip install pypdf
"""
import base64, json, sys
from pypdf import PdfReader, PdfWriter

def main(src, data, out=None):
    with open(data, encoding='utf-8') as f:
        recipes = json.load(f)
    if isinstance(recipes, dict):
        recipes = [recipes]
    if not all(isinstance(r, dict) and r.get('title') for r in recipes):
        sys.exit('Jedes Rezept braucht mindestens einen "title".')
    packed = base64.b64encode(json.dumps({'v': 1, 'recipes': recipes}, ensure_ascii=False).encode('utf-8')).decode('ascii')
    w = PdfWriter(clone_from=PdfReader(src))
    w.add_metadata({'/Keywords': 'NomNomZilla nnz1:' + packed, '/Subject': 'NomNomZilla-Rezeptkarte'})
    with open(out or src, 'wb') as f:
        w.write(f)
    print(f'{out or src}: {len(recipes)} Rezept(e) eingebettet')

if __name__ == '__main__':
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    main(*sys.argv[1:4])
