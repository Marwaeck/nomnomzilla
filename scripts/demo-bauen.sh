#!/bin/sh
# Baut die Live-Demo für die Projektseite: die echte App aus public/, aber ohne Server.
# demo/demo.js beantwortet die api/-Anfragen im Browser, demo/rezepte.json liefert Beispielrezepte.
# Aufruf: scripts/demo-bauen.sh docs/demo
# Die Bibliotheken sind dieselben wie im Dockerfile (Stufe "vendor"), bitte gemeinsam pflegen.
set -eu
ziel="${1:-docs/demo}"
root="$(cd "$(dirname "$0")/.." && pwd)"
version="$(tr -d '[:space:]' < "$root/VERSION" 2>/dev/null || echo dev)"
build="$(git -C "$root" rev-parse --short HEAD 2>/dev/null || echo demo)"

rm -rf "$ziel" && mkdir -p "$ziel/vendor/fonts"
cp -R "$root/public/." "$ziel/"
cp "$root/demo/demo.js" "$root/demo/rezepte.json" "$ziel/"

tmp="$(mktemp -d)"
( cd "$tmp" && npm init -y >/dev/null \
  && npm install --silent --no-audit --no-fund html2canvas@1.4.1 jspdf@2.5.1 pdfjs-dist@3.11.174 @fontsource/inter@5 @fontsource/bricolage-grotesque@5 )
nm="$tmp/node_modules"
cp "$nm/html2canvas/dist/html2canvas.min.js" "$nm/jspdf/dist/jspdf.umd.min.js" \
   "$nm/pdfjs-dist/build/pdf.min.js" "$nm/pdfjs-dist/build/pdf.worker.min.js" "$ziel/vendor/"
cp "$nm"/@fontsource/inter/files/inter-latin-[4567]00-normal.woff2 \
   "$nm"/@fontsource/bricolage-grotesque/files/bricolage-grotesque-latin-[68]00-normal.woff2 "$ziel/vendor/fonts/"
rm -rf "$tmp"

# Demo-Skript vor local.js einhängen, Version eintragen, nicht von Suchmaschinen indexieren lassen
sed -i.bak \
  -e 's#<script src="local.js"></script>#<script src="demo.js"></script>\n<script src="local.js"></script>#' \
  -e "s#__NNZ_VERSION__#$version#g" -e "s#__NNZ_BUILD__#$build#g" \
  -e 's#<title>NomNomZilla</title>#<title>NomNomZilla · Live-Demo</title>\n<meta name="robots" content="noindex">#' \
  "$ziel/index.html"
rm -f "$ziel/index.html.bak"
grep -q 'src="demo.js"' "$ziel/index.html" || { echo "demo.js konnte nicht eingehängt werden" >&2; exit 1; }
echo "Demo gebaut in $ziel (Version $version, $build)"
