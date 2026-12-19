# NomNomZilla

![NomNomZilla](docs/social-preview.png)

**Website:** [marwaeck.github.io/nomnomzilla](https://marwaeck.github.io/nomnomzilla/) · **Live-Demo:** [ausprobieren ohne Installation](https://marwaeck.github.io/nomnomzilla/demo/)

Das Familien-Rezeptbuch für den eigenen Server. Läuft als Docker-Container, zum Beispiel auf Unraid oder mit Docker Desktop unter Windows und macOS, und ist im Heimnetz von jedem Gerät per Browser erreichbar.

- **Rezepte suchen und gruppieren** nach Kategorie, Küche, Ernährung, Zeit, Schwierigkeit, Saison, Hauptzutat oder Stichwort
- **Pizza mit Teigzeit:** eigene Kategorie Pizza. Die Teig- bzw. Gehzeit (z. B. 24 Std.) ist ein eigenes Merkmal: Sie steht auf der Karte und der Kachel, lässt sich im Editor in Stunden eintragen und das Buch nach **Teigzeit** gruppieren. Rezepte mit langer Teigzeit zählen nicht als „Bis 30 Min.“, der Vorschlag erinnert ans rechtzeitige Ansetzen, und die **Teig-Erinnerung** rechnet aus, wann der Teig angesetzt werden muss, und legt es als Termin in den Kalender. Dazu kommt die **Hydration** (Wasser ÷ Mehl in %): Sie wird aus den Zutaten berechnet (Mehl und Wasser in g/ml, Vorteig zählt mit), kann im Editor überschrieben werden und ist ebenfalls gruppierbar.
- **Kochmodus:** ein Schritt pro Bildschirm in großer Schrift, Zutaten zum Abhaken, das Display bleibt an. Zeitangaben wie „10 Minuten köcheln“ lassen sich antippen und starten einen **Timer**
- **Portionen umrechnen:** im Rezept mit − und + die Menge ändern, Zutaten, Karte, Export und Kochmodus rechnen mit
- **Lieblinge und Sterne pro Person:** jedes Familienmitglied vergibt sein Herz und 1–5 Sterne, Filter „♥ Lieblinge“, Gruppieren nach Bewertung, der Vorschlag bevorzugt Beliebtes
- **Wochenplan:** Gerichte auf die Wochentage legen, „Freie Tage füllen“ schlägt passende Hauptgerichte vor, Portionen pro Tag einstellbar
- **Einkaufsliste:** Zutaten aus einem Rezept oder dem ganzen Wochenplan übernehmen, gleiche Zutaten werden zusammengezählt und nach Gängen im Laden sortiert. Abhaken im Laden klappt auch, wenn das WLAN kurz weg ist
- **Eigene Fotos und Notizen** pro Rezept, z. B. das Foto vom selbst gekochten Gericht und „nächstes Mal weniger Salz“
- **Papierkorb:** Gelöschte Rezepte bleiben 30 Tage liegen und lassen sich wiederherstellen, direkt nach dem Löschen reicht ein Tipp auf **Rückgängig**
- **Automatische Sicherung** jeden Tag mit Änderungen, die letzten 30 bleiben liegen. Unter **Sicherungen** in der App holst du ein einzelnes Rezept oder den ganzen Stand eines Tages zurück
- **Warnung bei gleichzeitigem Bearbeiten:** Ändern zwei Leute dasselbe Rezept, meldet die App „Wurde inzwischen geändert“, statt die andere Änderung stillschweigend zu überschreiben
- **Rezeptkarten exportieren** als DIN-A4-PDF, PNG oder HTML, auch mehrere Karten in einem PDF
- **Familienkochbuch als PDF:** Deckblatt mit Titel und Widmung, Inhaltsverzeichnis nach Kategorie mit Seitenzahlen und danach alle Rezeptkarten in einer Datei, zum Drucken oder Verschenken
- **„Was essen wir heute?“**: vier kurze Fragen, dann ein Vorschlag aus euren Rezepten, bevorzugt was länger nicht gekocht wurde
- **Live-Abgleich**: Was auf einem Gerät gespeichert wird, erscheint sofort auf allen anderen
- **Rezepte per Link holen:** Chefkoch- oder Blog-Adresse einfügen, Zutaten, Schritte, Zeit und Portionen werden aus den Rezeptdaten der Seite gelesen, ohne Claude und ohne API-Schlüssel
- **Eigene Rezeptkarten-PDFs hochladen**, auch mehrere auf einmal, ganz ohne Internet
- **Import aus fremden PDFs und Text** mit Claude (optional, siehe unten)

Kartenexport, Suche, Assistent und Bearbeiten laufen komplett im Container und im Browser. Es werden keine externen Dienste, CDNs oder Schriften aus dem Internet geladen. Nur der Import per Link ruft die eingefügte Rezeptseite ab.

## Installation auf Unraid

### Variante A: Template einmal hinterlegen (empfohlen)

1. Im Unraid-Terminal:
   ```sh
   wget -O /boot/config/plugins/dockerMan/templates-user/my-NomNomZilla.xml \
     https://raw.githubusercontent.com/Marwaeck/nomnomzilla/main/unraid/nomnomzilla.xml
   ```
2. **Docker** → **Container hinzufügen** → bei „Vorlage“ **NomNomZilla** auswählen.
3. Optional Passwort und Anthropic-API-Schlüssel eintragen, dann **Anwenden**.
4. Die App ist unter `http://<unraid-ip>:6767` erreichbar.

### Variante B: Ohne Template

Docker → Container hinzufügen, und von Hand eintragen:

| Feld | Wert |
|---|---|
| Repository | `ghcr.io/marwaeck/nomnomzilla:latest` |
| Port | Container `8080` → Host `6767` (oder ein anderer freier Port) |
| Pfad | Container `/data` → Host `/mnt/user/appdata/nomnomzilla` |

### Updates

Jeder Push auf `main` baut über GitHub Actions automatisch ein neues Image. In Unraid erscheint dann bei NomNomZilla „Update verfügbar“, ein Klick genügt. Die Rezepte in `/data` bleiben dabei erhalten.

### Version und Update in der App

Ganz unten in der App stehen die installierte Version (z. B. `Version 1.0.0 (a1b2c3d)`) und die Knöpfe **Nach Update suchen** und **App neu laden**. Läuft auf dem Server eine neuere Version, zeigt die App oben von selbst „Neue Version ist da“ mit **Jetzt aktualisieren**. Das hilft vor allem, wenn NomNomZilla als App auf dem Homescreen liegt, wo es keinen Neu-laden-Knopf gibt. Die App prüft beim Öffnen, beim Zurückholen in den Vordergrund und alle 15 Minuten.

Die Versionsnummer steht in der Datei [`VERSION`](VERSION). Für ein neues Release dort die Nummer erhöhen. Das Image bekommt dann zusätzlich zu `latest` auch diesen Tag (z. B. `ghcr.io/marwaeck/nomnomzilla:1.6.1`), und die Projektseite zeigt die neue Nummer.

## Installation mit Docker Desktop (Windows, Mac) oder Docker unter Linux

Das Image läuft auf Intel/AMD und auf ARM, also auch auf Macs mit Apple-Chip und auf einem Raspberry Pi.

### Variante A: Mit `docker-compose.yml` (empfohlen)

1. [Docker Desktop](https://www.docker.com/products/docker-desktop/) installieren und starten.
2. Einen Ordner anlegen, z. B. `NomNomZilla`, und die Datei [`docker-compose.yml`](docker-compose.yml) hineinlegen.
3. In diesem Ordner ein Terminal öffnen (Windows: PowerShell) und starten:
   ```sh
   docker compose up -d
   ```
4. Im Browser [http://localhost:6767](http://localhost:6767) öffnen. Andere Geräte im Heimnetz erreichen die App unter `http://<ip-des-rechners>:6767`.

Passwort, Claude-Import oder einen anderen Port stellst du über eine Datei `.env` im selben Ordner ein. Vorlage: [`.env.example`](.env.example). Danach `docker compose up -d` noch einmal ausführen.

**Update:** `docker compose pull` und dann `docker compose up -d`.

### Variante B: Ein einziger Befehl

```sh
docker run -d --name nomnomzilla --restart unless-stopped -p 6767:8080 -v nomnomzilla-data:/data ghcr.io/marwaeck/nomnomzilla:latest
```

Mit Claude-Import zusätzlich `-e ANTHROPIC_API_KEY=sk-ant-...` vor den Image-Namen setzen.

### Variante C: Nur über die Oberfläche von Docker Desktop

1. Oben in der Suche `ghcr.io/marwaeck/nomnomzilla` eingeben, **Pull** klicken.
2. Unter **Images** beim Image auf **Run** (▶) klicken und **Optional settings** aufklappen.
3. Host port `6767`, bei Volumes als Host path einen Ordner wählen (z. B. `Dokumente\NomNomZilla`) und Container path `/data`.
4. Optional bei Environment variables `ANTHROPIC_API_KEY` oder `APP_PASSWORD` eintragen, dann **Run**.

### Wo liegen die Daten?

Mit Variante A und B im Docker-Volume `nomnomzilla-data`. Es bleibt bei Updates und beim Löschen des Containers erhalten. Zum Sichern genügt **Sicherungen → Aktuellen Stand als Datei herunterladen** in der App. Wer die Datei lieber direkt im eigenen Ordner haben will, ersetzt in der `docker-compose.yml` die Zeile `nomnomzilla-data:/data` durch `./data:/data`.

## Einstellungen

| Variable | Pflicht | Bedeutung |
|---|---|---|
| `APP_PASSWORD` | nein | Wenn gesetzt, fragt der Browser einmal nach Benutzername (beliebig) und Passwort. |
| `ANTHROPIC_API_KEY` | nein | Schaltet den Claude-Import für fremde PDFs und Text frei. Eigene Rezeptkarten lassen sich auch ohne Schlüssel hochladen. |
| `ANTHROPIC_MODEL` | nein | Modell für den Import, Standard `claude-sonnet-5-5`. |
| `URL_IMPORT_ALLOW_PRIVATE` | nein | `1` erlaubt den Import per Link auch von Adressen im eigenen Netz (z. B. `192.168.…`). Standard aus. |
| `BACKUP_KEEP` | nein | Anzahl automatischer Sicherungen in `/data/backups`, Standard `30`. `0` schaltet sie aus. |
| `TRASH_DAYS` | nein | So viele Tage bleiben gelöschte Rezepte im Papierkorb, Standard `30`. `0` löscht sofort endgültig. |
| `PUID` / `PGID` | nein | Besitzer der Dateien in `/data`, Standard `99`/`100` (Unraid nobody:users). |
| `PORT` | nein | Interner Port, Standard `8080`. |

### Rezepte per Link holen

Unter **Importieren** die Adresse einer Rezeptseite einfügen und **Rezept holen** drücken. Fast jede Rezeptseite, ob Chefkoch, Kochblog oder Zeitschrift, liefert das Rezept unsichtbar als strukturierte Daten mit (schema.org „Recipe“). NomNomZilla liest daraus Titel, Beschreibung, Portionen, Zeit, Zutaten mit Mengen und die Schritte. Zeitangaben in den Schritten werden **fett**, damit der Kochmodus Timer daraus macht. Kategorie, Ernährung, Hauptzutat und Illustration werden wie beim PDF-Import geschätzt. Das Bild der Seite wird heruntergeladen und als erstes Foto beim Rezept gespeichert (in `/data/photos`, kein Verweis auf die fremde Seite). Das Rezept öffnet sich zum Prüfen im Editor, im Rezept steht danach ein Link zur Quelle.

- Das läuft ohne Claude und ohne API-Schlüssel. Der Container braucht dafür Internet, denn der Server ruft die Seite ab (so gibt es keine Probleme mit gesperrten Zugriffen aus dem Browser).
- Seiten ohne Rezeptdaten liest der Claude-Import, falls er scharfgeschaltet ist. Sonst meldet die App, dass auf der Seite keine Daten stecken.
- Adressen im eigenen Netz werden nicht abgerufen, damit niemand über NomNomZilla ins Heimnetz greifen kann. Wer zum Beispiel aus einem eigenen Rezeptserver importieren will, setzt `URL_IMPORT_ALLOW_PRIVATE=1`.

### Eigene Rezeptkarten hochladen

Über **Importieren** lassen sich PDFs im NomNomZilla-Kartenlayout hochladen, auch mehrere Dateien und mehrseitige PDFs auf einmal. Das läuft komplett im Browser, ohne API-Schlüssel und ohne Internet.

- **PDFs aus dem Export** der App enthalten die Rezeptdaten unsichtbar in den Metadaten und kommen exakt so zurück, wie sie gespeichert waren.
- **PDFs nach demselben Muster**, zum Beispiel eine als PDF gedruckte HTML-Karte, werden anhand des Layouts gelesen: Titel, Untertitel, Kategorie und Stichwort aus der Kopfzeile, Menge, Zeit, Kochgeschirr, Zutaten, Tipp, Schritte (mit **fett**) und die Farbe der Kopfzeile. Auch freiere Varianten werden verstanden: eigene Merkmale statt Menge/Zeit/Kochgeschirr (z. B. Gesamtzeit, Ergibt, Backen), Zwischenüberschriften bei den Zutaten, Kästen wie „Hinweis“ oder „Backform“ und Karten mit nummerierten Varianten statt Zutatenliste. Was keinen eigenen Platz auf der Karte hat, landet im Tipp. Ernährung, Hauptzutat und Illustration werden geschätzt, ebenso die Kategorie, wenn die Kopfzeile keine bekannte nennt (z. B. „Rührkuchen“ → Gebäck, „Würzöl“ → Saucen & Extras). Küche, Schwierigkeit und Saison stehen meist nicht auf der Karte und bleiben dann leer.
- **Ein einzelnes Rezept** öffnet sich zum Prüfen im Editor. Mehrere werden direkt gespeichert; Rezepte mit einem Titel, den es schon gibt, werden übersprungen.
- **Einordnung nachbessern:** Unter **Mehrere auswählen** Rezepte antippen (oder **Alle sichtbaren**) und **Einordnung neu raten** drücken. Leere Kategorien werden ergänzt, Pizzen in die Kategorie Pizza verschoben, Ernährung und Hauptzutat neu geschätzt. Bei Pizza wird die Teigzeit aus den Schritten gelesen („24 Stunden gehen lassen“); steckte sie bisher in der Zeit, bleibt dort nur der Rest. Fehlt die Hydration, wird sie aus Mehl und Wasser ergänzt. Vorher zeigt die App, was sich ändert.
- PDFs aus Versionen vor diesem Update enthalten die Karte nur als Bild. Die lassen sich nur mit dem Claude-Import lesen.
- **Handgeschriebene Karten** (z. B. das Maya-Spezial-Formular) sind für die App nur ein Bild. Damit sie trotzdem ohne Claude importiert werden, kann man die Rezeptdaten unsichtbar hineinschreiben: `python3 scripts/rezept-einbetten.py karte.pdf rezept.json`. Die Seite bleibt unverändert, nur die Metadaten bekommen dasselbe Format wie ein Export. `rezept.json` enthält die Felder der App, z. B. `title`, `category`, `special` (`Maya` oder `Maria`), `ingredients` (`[{"a":"500 g","n":"Joghurt"}]`), `steps` (`[{"t":"Schichten","x":"…"}]`), `tip` und `ratings` (`{"Maya":{"stars":5}}`). Ohne eingebettete Daten liest der Claude-Import die Handschrift vom Seitenbild.
- **Originalkarte bleibt erhalten:** Beim Import einer Seite mit Handschrift oder Fotos speichert NomNomZilla die Seite als Bild mit. Ansicht, PDF- und PNG-Export und das Familienkochbuch zeigen dann diese Originalkarte; ein Knopf in der Ansicht schaltet auf die abgetippte Karte um. Gibt es das Rezept schon ohne Original, wird die Originalkarte beim erneuten Import nachgetragen.

### Import mit Claude scharfschalten

1. Unter [console.anthropic.com](https://console.anthropic.com) einen API-Schlüssel anlegen und etwas Guthaben aufladen.
2. Den Schlüssel im Unraid-Template bei „Anthropic API-Schlüssel“ eintragen und den Container neu starten.
3. Unter **Importieren** kannst du jetzt auch fremde PDFs und Text einlesen. PDFs mit Text kosten pro Rezept etwa einen Cent, gescannte Seiten etwas mehr, weil jede Seite als Bild gelesen wird.

Der Schlüssel bleibt auf dem Server, der Browser bekommt ihn nie zu sehen.

## Wenn der Container nicht startet

- **Port belegt:** Meldet Unraid beim Start „port is already allocated“, ist der Host-Port schon vergeben. Im Template einen anderen Port eintragen. Ports 6665–6669 meiden, die blockieren Browser.
- **Log ansehen:** Docker-Tab → NomNomZilla-Symbol → **Logs**. Bei einem normalen Start steht dort „NomNomZilla 1.6.1 (…) läuft auf Port 8080“.
- **Rechte:** Der Container übernimmt `/mnt/user/appdata/nomnomzilla` beim Start selbst für `PUID:PGID` (99:100).

## Kochmodus und Timer

Im geöffneten Rezept startet **Kochmodus starten** die Ansicht für die Küche: erst die Zutaten zum Abhaken, dann ein Schritt pro Bildschirm. Blättern mit **Weiter**/**Zurück**, durch Wischen oder mit den Pfeiltasten, **Aa** macht die Schrift größer. Auf dem Tablet quer stehen die Zutaten daneben. Wer zwischendurch die App schließt, landet beim nächsten Öffnen wieder beim selben Schritt.

Zeitangaben in den Schritten („8 Minuten“, „1 ½ Stunden“, „eine halbe Stunde“) sind markiert. Antippen startet einen Timer, unten rechts läuft der Countdown, auch außerhalb des Kochmodus und nach einem Neuladen. Mit **+1** gibt es eine Minute mehr. Ist die Zeit um, piept und vibriert das Gerät. Bei Spannen wie „8–10 Minuten“ startet der Timer mit der kleineren Zahl. Timer gehören zum jeweiligen Gerät und werden nicht abgeglichen.

Das Display bleibt im Kochmodus an. Zuverlässig klappt das über HTTPS (Browser-Funktion „Wake Lock“, siehe [HTTPS im Heimnetz](#https-im-heimnetz)). Im Heimnetz über `http://` nutzt die App ersatzweise ein winziges stummes Video, das die meisten Handys wach hält. Oben rechts steht „Display bleibt an“, wenn es geklappt hat.

## Portionen umrechnen

Im geöffneten Rezept stehen unter den Angaben **Portionen** mit − und +. Die Grundmenge kommt aus dem Feld „Menge“ („ca. 4 Portionen“, „2 Pizzen“, „1 Blech“). Umgerechnet werden die Zahlen in der Mengenspalte der Zutaten, auch Brüche wie „1 ½“ oder „1/2“ und Spannen wie „2–3“. Gramm und Milliliter werden sinnvoll gerundet (ab 250 auf 10, ab 50 auf 5), Löffel, Stück und Co. auf Viertel und Drittel. Karte, Export und Kochmodus nutzen die umgerechnete Fassung, gespeichert wird nichts. Mengen im Text der Schritte („300 ml Wasser dazu“) bleiben, wie sie sind. Steht in „Menge“ keine Zahl, gibt es stattdessen einen Faktor (× ½ bis × 6).

## Lieblinge und Sterne

Jedes Gerät merkt sich, wer es benutzt (Knopf **Wer bist du?** in der Leiste, nur ein Name, kein Konto). Im Rezept vergibt man dann sein Herz und 1–5 Sterne, nochmal auf denselben Stern tippen nimmt die Bewertung zurück. Darunter stehen die Bewertungen der anderen und der Schnitt. Die Kachel zeigt ♥ für eigene Lieblinge und den Sterne-Schnitt. **♥ Lieblinge** filtert auf die eigenen Herzen, gruppieren lässt sich nach **Bewertung** und **Lieblinge von …**. „Was essen wir heute?“ zieht gut bewertete Rezepte und Lieblinge leicht vor. Gespeichert wird das im Rezept als `ratings` (Name → Sterne, Herz).

## Wochenplan und Einkaufsliste

**Wochenplan** (Knopf in der oberen Leiste): Für jeden Tag der Woche lassen sich ein oder mehrere Gerichte eintragen, per Suche, per **Zilla schlägt was vor** oder als freier Text („Reste“, „Essen gehen“). **Freie Tage füllen** belegt alle leeren Tage ab heute mit Hauptgerichten und bevorzugt, was ihr mögt und länger nicht gekocht habt. Mit − und + stellt ihr die Portionen pro Tag ein. Aus einem geöffneten Rezept und aus „Was essen wir heute?“ geht es mit **+ Wochenplan** direkt auf einen Tag.

**Einkaufsliste:** **+ Einkaufsliste** im Rezept (mit der gerade eingestellten Portionenzahl) oder **Zutaten auf die Einkaufsliste** im Wochenplan öffnet erst eine Auswahl. Was ihr schon im Haus habt, wählt ihr ab, Gewürze und Vorrat sind schon abgewählt. Auf der Liste werden gleiche Zutaten zusammengezählt (200 g + 1 kg Mehl = 1,2 kg), nach Gängen im Laden sortiert und beim Abhaken nach unten in „Im Wagen“ geschoben. Eigene Einträge wie „1 l Milch“ tippt ihr oben ein. **Als Text kopieren** gibt die Liste zum Verschicken per Nachricht.

Liste und Plan gelten für die ganze Familie und gleichen sich live ab. Sie liegen in `plan.json` im Datenordner. Die Liste merkt sich jedes Gerät zusätzlich: Reißt im Laden die Verbindung ab, lässt sich weiter abhaken, die Änderungen gehen raus, sobald der Server wieder erreichbar ist. Die App sollte dafür offen bleiben, ein Neuladen ohne Verbindung klappt nicht. Unterwegs ganz ohne Heimnetz hilft ein VPN (siehe unten) oder vorher **Als Text kopieren**.

## Teig-Erinnerung

Bei Rezepten mit Teigzeit (zum Beispiel Pizza mit 24 Std.) steht im geöffneten Rezept **Teig-Erinnerung in den Kalender**. Du wählst Tag und Uhrzeit, zu der gegessen wird, und die App rechnet rückwärts: Essenszeit minus Arbeits- und Backzeit (Feld „Zeit“) ergibt **Loslegen**, davon noch einmal die Teigzeit abgezogen ergibt **Teig ansetzen**. Ist es dafür schon zu spät, nennt die App die früheste mögliche Essenszeit und übernimmt sie auf Wunsch.

**In den Kalender** lädt eine `.ics`-Datei mit dem Termin „Teig ansetzen“ (Erinnerung 10 Minuten vorher) und, wenn gewünscht, „Loslegen“ (15 Minuten vorher). In der Beschreibung stehen die Zutaten mit der eingestellten Portionenzahl. Auf dem iPhone öffnet sich danach die Kalender-Vorschau mit **Hinzufügen**, auf Android die Datei in der Download-Meldung antippen und mit der Kalender-App öffnen. Im Wochenplan steht bei Gerichten mit Teigzeit ein ⏰, dann ist der Tag schon vorausgefüllt. Die zuletzt gewählte Uhrzeit merkt sich jedes Gerät. Es wird nichts auf dem Server gespeichert.

## Eigene Fotos und Notizen

Unten im geöffneten Rezept stehen **Eure Fotos & Notizen**. **+ Foto** öffnet auf dem Handy Kamera oder Galerie, das Bild wird vor dem Hochladen auf 1600 px verkleinert. Das neueste Foto ersetzt auf der Kachel die Illustration. Notizen wie „Nächstes Mal weniger Salz“ tragen den Namen aus **Wer bist du?** und das Datum, sie erscheinen auch im Kochmodus und werden bei der Suche gefunden. Die Rezeptkarte bleibt unverändert. Fotos liegen als Dateien in `photos/` im Datenordner, im Rezept steht nur der Dateiname.

## Familienkochbuch als PDF

**Kochbuch als PDF** (über der Rezeptliste) macht aus dem ganzen Buch eine einzige PDF: ein Deckblatt mit Titel, optionaler Widmung („Für Oma, Weihnachten 2026“), der Zahl der Rezepte und Illustrationen in der gewählten Farbe, dann das Inhaltsverzeichnis nach Kategorie (Reihenfolge wie in der App, innerhalb einer Kategorie alphabetisch) mit Seitenzahlen und danach alle Rezeptkarten mit Seitenzahl unten. Einträge im Inhaltsverzeichnis sind anklickbar, und die PDF hat Lesezeichen pro Kategorie und Rezept.

Wählbar sind **Alle** Rezepte, die **gerade angezeigten** (Suche und Filter) oder die **ausgewählten** (über **Mehrere auswählen**, dort auch der Knopf **Als Kochbuch**). Das Ganze läuft komplett im Browser, ohne Internet. Pro Rezept kommt eine Seite dazu, rund 0,25 MB, 70 Rezepte ergeben also knapp 20 MB und brauchen auf dem Rechner etwa eine Minute, auf dem Handy länger. Wie bei den einzelnen Karten stecken die Rezeptdaten in der PDF: Über **Importieren** kommt das Kochbuch wieder ins Buch, schon vorhandene Rezepte werden übersprungen.

## Daten und Sicherung

Alle Rezepte liegen in `/mnt/user/appdata/nomnomzilla/recipes.json`, Wochenplan und Einkaufsliste in `plan.json`, eigene Fotos im Unterordner `photos/`. Nimm den ganzen Ordner in dein Appdata-Backup auf. Die heruntergeladene Sicherung enthält nur die Rezepte samt Notizen, keine Fotos. Zusätzlich lädt **Sicherungen → Aktuellen Stand als Datei herunterladen** in der App die aktuelle Datei herunter. Zum Wiederherstellen legst du sie einfach wieder als `recipes.json` in den Ordner und startest den Container neu.

**Papierkorb:** Gelöschte Rezepte landen in `trash.json` im Datenordner und bleiben 30 Tage dort (einstellbar mit `TRASH_DAYS`). Direkt nach dem Löschen zeigt die App **Rückgängig**, später holt der Knopf **Papierkorb** sie zurück. Danach werden sie endgültig gelöscht.

**Automatische Sicherung:** Vor der ersten Änderung eines Tages kopiert NomNomZilla den bisherigen Stand nach `backups/recipes-JJJJ-MM-TT.json` im Datenordner. Es gibt also pro Tag mit Änderungen eine Sicherung vom Stand davor, die neuesten 30 bleiben liegen (einstellbar mit `BACKUP_KEEP`). Ganz unten in der App steht, wann zuletzt gesichert wurde. **Zurückholen in der App:** Der Knopf **Sicherungen** zeigt alle Tage. Pro Tag siehst du, welche Rezepte heute fehlen oder seitdem geändert wurden, und holst einzelne davon oder gleich den ganzen Stand zurück. Vor jedem Zurückholen legt der Server den aktuellen Stand als `backups/vor-wiederherstellung-….json` ab (die letzten 5), das Zurückholen lässt sich also selbst wieder rückgängig machen. Von Hand geht es weiterhin so: die gewünschte Datei als `recipes.json` in den Datenordner kopieren und den Container neu starten.

Beim allerersten Start ohne Daten wird die Bacon-One-Pot-Pasta als Beispielrezept angelegt.

## HTTPS im Heimnetz

NomNomZilla läuft im Heimnetz problemlos über `http://`. Manche Browser-Funktionen gibt es aber nur über HTTPS:

- Im **Kochmodus** bleibt das Display zuverlässig an (über `http://` hilft nur ein Trick, der nicht auf jedem Handy klappt).
- **Als Text kopieren** auf der Einkaufsliste nutzt die normale Zwischenablage.
- Android-Chrome installiert NomNomZilla als **richtige App** statt als Lesezeichen.
- Das Passwort (`APP_PASSWORD`) geht nicht mehr im Klartext durchs WLAN.

Es gibt zwei gute Wege. Für beide braucht NomNomZilla selbst keine Änderung.

### Weg 1: Tailscale (am schnellsten, Unraid 7 oder neuer)

Tailscale verbindet eure Geräte untereinander und stellt für jeden Container ein echtes Zertifikat aus. Nebenbei klappt der Zugriff damit auch von unterwegs. Dafür braucht jedes Handy die Tailscale-App und eine Anmeldung in eurem Tailnet.

1. Auf [login.tailscale.com](https://login.tailscale.com/admin/dns) unter **DNS** **MagicDNS** und **HTTPS Certificates** einschalten.
2. In Unraid das **Tailscale**-Plugin installieren und anmelden (empfohlen).
3. **Docker** → NomNomZilla → **Bearbeiten**: **Use Tailscale** einschalten, als **Tailscale Hostname** zum Beispiel `nomnomzilla` eintragen, bei **Serve** den Punkt **Serve** wählen (nicht „Funnel“, das würde die App ins Internet stellen). Den Port übernimmt Unraid aus dem WebUI-Eintrag.
4. **Anwenden**, dann im Log des Containers den Link „To authenticate, visit …“ öffnen und das Gerät freigeben.
5. Auf jedem Handy mit laufender Tailscale-App `https://nomnomzilla.<dein-tailnet>.ts.net` öffnen. Der erste Aufruf dauert ein paar Sekunden, weil das Zertifikat ausgestellt wird.

Der Hostname steht danach in einem öffentlichen Zertifikatsverzeichnis. Nimm also keinen Namen, der etwas über dich verrät. Weitere Details stehen in der [Unraid-Anleitung zu Tailscale](https://docs.unraid.net/unraid-os/system-administration/secure-your-server/tailscale/).

### Weg 2: Eigene Adresse mit Nginx Proxy Manager (ohne App auf den Handys)

Hier bekommt NomNomZilla eine Adresse wie `https://meinezilla.duckdns.org`, die nur im Heimnetz funktioniert. Am Router wird nichts freigegeben, das Zertifikat kommt per DNS-Nachweis von Let's Encrypt.

1. **Feste IP:** Gib dem Unraid-Server im Router eine feste Adresse, zum Beispiel `192.168.178.10`.
2. **DuckDNS:** Auf [duckdns.org](https://www.duckdns.org) anmelden, eine Subdomain anlegen (zum Beispiel `meinezilla`) und als IP **die Heimnetz-Adresse des Servers** eintragen, nicht die öffentliche. Den **Token** oben auf der Seite notieren.
3. **FRITZ!Box:** Der DNS-Rebind-Schutz blockiert sonst Namen, die auf eine Heimnetz-Adresse zeigen. Unter **Heimnetz → Netzwerk → Netzwerkeinstellungen** beim **DNS-Rebind-Schutz** die Adresse `meinezilla.duckdns.org` als Ausnahme eintragen. Bei Pi-hole oder AdGuard Home ist das in der Regel nicht nötig.
4. **Nginx Proxy Manager** aus den Unraid-Apps installieren. Unraid selbst belegt meist die Ports 80 und 443. Entweder lässt du dem Proxy Manager die Ports aus dem Template (dann hängt an der Adresse später die Portnummer, zum Beispiel `:18443`), oder du stellst unter **Einstellungen → Verwaltungszugang** die Ports der Unraid-Oberfläche um und gibst 80/443 an den Proxy Manager.
5. Im Proxy Manager unter **SSL Certificates → Add SSL Certificate → Let's Encrypt**: Domain `meinezilla.duckdns.org`, **Use a DNS Challenge** einschalten, Anbieter **DuckDNS**, bei Credentials `dns_duckdns_token=DEIN_TOKEN` eintragen und speichern.
6. **Hosts → Proxy Hosts → Add Proxy Host:** Domain `meinezilla.duckdns.org`, Scheme `http`, Forward Hostname/IP `192.168.178.10`, Forward Port `6767`, **Block Common Exploits** an. Im Reiter **SSL** das Zertifikat wählen und **Force SSL** einschalten. Der Live-Abgleich funktioniert ohne weitere Einstellungen, weil NomNomZilla dem Proxy selbst sagt, dass er nicht puffern soll.
7. `https://meinezilla.duckdns.org` öffnen (gegebenenfalls mit `:Port`).

Das Zertifikat erneuert der Proxy Manager selbst. Ein Reverse Proxy mit eigener Zertifizierungsstelle (etwa Caddy mit `tls internal`) geht auch, dann muss aber jedes Handy einmal das Stammzertifikat installieren. Das ist fummelig, deshalb hier nicht beschrieben.

### Nach dem Umzug auf HTTPS

Die Rezepte, der Wochenplan und die Einkaufsliste liegen auf dem Server und sind sofort da. Was sich jedes Gerät selbst merkt, hängt aber an der Adresse: Unter der neuen Adresse muss jedes Gerät einmal **Wer bist du?** neu wählen. Laufende Timer, der Fortschritt im Kochmodus und Hell/Dunkel stehen dort auf Anfang. Die Homescreen-App mit der alten `http://`-Adresse löschen und neu anlegen.

## Von außerhalb des Heimnetzes

Am einfachsten über ein VPN (z. B. WireGuard in Unraid oder Tailscale, siehe [Weg 1](#weg-1-tailscale-am-schnellsten-unraid-7-oder-neuer)). Wenn du NomNomZilla über einen Reverse Proxy ins Internet stellst, setz unbedingt `APP_PASSWORD` und nutze HTTPS.

## Lokal starten (ohne Docker)

```sh
DATA_DIR=./data node server.js
```

Node.js 22 genügt, es gibt keine Abhängigkeiten. Für Kartenexport und PDF-Import müssen die Dateien aus dem `vendor`-Schritt im `Dockerfile` unter `public/vendor/` liegen.

## In der Unraid-App-Liste veröffentlichen

Damit NomNomZilla unter **Apps** (Community Applications) für alle auftaucht:

1. Repo öffentlich lassen, Template liegt unter `unraid/nomnomzilla.xml`.
2. Im [Unraid-Forum](https://forums.unraid.net/) einen Support-Thread anlegen und dessen Link als `<Support>` im Template eintragen.
3. Das Repo bei Community Applications einreichen (Anleitung im Forum-Bereich „Docker Containers“ → „Community Applications“).

## Projekt-Website

Die Website unter [marwaeck.github.io/nomnomzilla](https://marwaeck.github.io/nomnomzilla/) liegt im Ordner `docs/` und wird mit Jekyll gebaut. Jeder Push auf `main`, der `docs/` ändert, veröffentlicht sie über GitHub Actions neu. Lokal ansehen: `jekyll serve -s docs`.

Unter `/demo/` liegt eine Live-Demo: die echte App aus `public/`, die ohne Server im Browser läuft. Der Workflow baut sie bei jeder Veröffentlichung mit `scripts/demo-bauen.sh docs/demo` frisch zusammen. `demo/demo.js` beantwortet dabei die Anfragen an `api/…` im Browser und speichert im `localStorage`, `demo/rezepte.json` enthält die Beispielrezepte. Ändert sich die App in `public/`, wird die Demo automatisch mit aktualisiert. Lokal: erst `scripts/demo-bauen.sh docs/demo`, dann `jekyll serve -s docs`.
