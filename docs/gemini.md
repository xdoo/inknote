# Gemini lokal einrichten und prüfen

Hey Teacher kann serverseitig Text und mehrere Bilder an Gemini senden und
strukturierte Antworten anfordern. Die Integration stellt den Client für
künftige serverseitige KI-Funktionen bereit. Der Verbindungstest ist ein
separater Node.js-Befehl. Die App startet mit oder ohne Gemini-Konfiguration.

## App starten

Führe diese Befehle im Projektordner mit Node.js 22 oder neuer aus.

```bash
npm ci
npm run db:local
npm run dev
```

Die lokale App ist unter <http://localhost:8801> erreichbar. Beende Wrangler
nach der Abnahme mit Strg+C.

## Gemini konfigurieren

Lege die Datei `.dev.vars` neben `wrangler.toml` im Projektordner an und
übernimm die folgenden Einträge in die Datei.

```dotenv
GEMINI_API_KEY=dein-api-schluessel
GEMINI_MODEL=gemini-3.1-flash-lite
AI_TIMEOUT_MS=30000
```

`GEMINI_MODEL` und `AI_TIMEOUT_MS` sind optional. Gezeigt sind ihre
Standardwerte. Das Standardmodell `gemini-3.1-flash-lite` wurde im tatsächlichen
Verbindungstest erfolgreich geprüft. Die Modell-ID steht ohne das Präfix
`models/` in der Datei.
Wähle ein Modell mit Unterstützung für Bilder und strukturierte Antworten.
Der Timeout gilt pro Anfrage einschließlich des Lesens der Antwort. Starte
einen bereits laufenden Wrangler nach Änderungen an `.dev.vars` neu.
Die Datei liegt außerhalb des statischen Verzeichnisses `public/` und ist
in Git ignoriert. Einen Schlüssel kannst du in [Google AI Studio](https://aistudio.google.com/apikey)
erstellen. Die [Modellreferenz](https://aistudio.google.com/docs/models/gemini-3.8-flash)
beschreibt das Standardmodell.

## Verbindung mit der tatsächlichen API testen

```bash
npm run test:gemini:live
```

Der Befehl liest `.dev.vars` im Projektordner und benötigt Internetzugang.
Er prüft zuerst eine kurze Textantwort und danach die Farben zweier
synthetischer PNGs in der vorgegebenen Reihenfolge per JSON-Schema. Bei Erfolg
gibt er das Modell und die von Gemini gemeldeten Token je Anfrage aus. Bei
Fehlern endet er mit Status 1 und einer deutschen Meldung. Die zwei Anfragen
verbrauchen Kontingent und können je nach Tarif Kosten verursachen. Der Befehl
läuft unabhängig von Wrangler.

## Serverseitigen Client verwenden

Pages Functions können `createAiClient(env)` aus `server/ai/index.mjs`
mit ihren vorhandenen Umgebungsbindungen aufrufen. `available` zeigt an,
ob ein Schlüssel vorhanden ist. Der Adapter prüft den Zugang erst beim Aufruf.
Als Eingaben akzeptiert `generate` einen Text, optional eine geordnete Liste
aus `{ mimeType, data }` mit Base64-Bildbytes, ein `schema`,
`maxOutputTokens`, `stopSequences` sowie ein `AbortSignal` als `signal`.
Der Client unterstützt PNG, JPEG, WebP, HEIC und HEIF als Inline-Daten.
Für Modellgrenzen und die zulässige Anfragengröße gelten die
[Gemini-Vorgaben für Bilder](https://aistudio.google.com/docs/image-understanding)
und die [GenerateContent-Referenz](https://aistudio.google.com/api-reference/generate-content).

`generate` liefert `text`, `model` und `usage`, bei strukturierten Antworten
zusätzlich das geparste JSON in `data`. Gemini erzwingt das Schema anhand seines
[unterstützten JSON-Schema-Umfangs](https://aistudio.google.com/docs/structured-output).
Der Client prüft die JSON-Syntax. Die fachliche Validierung der Inhalte liegt
beim Aufrufer. Fehlende Tokenfelder bleiben weg, vollständig fehlende
Tokenzahlen ergeben `usage: null`. Fehler enthalten einen stabilen `code`,
eine deutsche Meldung und eventuell gemeldete Tokenzahlen. Anfragen werden
einmal gesendet. Tokenverbrauch wird pro Anfrage zurückgegeben und kann vom
Aufrufer weiterverarbeitet werden.

## Automatisierte Abnahme

| Kriterium | Nachweis in `test/ai.test.mjs` |
| --- | --- |
| Text, Modell und Generierungsparameter | Prüft API-Ziel, HTTP-Methode, Header, Nutzdaten und zusammengesetzte Textantwort |
| Mehrere Bilder und JSON-Schema | Prüft beide Bilder samt MIME-Typ, Reihenfolge, Schema im Request und geparste Antwort |
| Tokenverbrauch | Prüft unveränderte Zähler einschließlich `0` Cache-Token, teilweise und vollständig fehlende Angaben sowie Token bei verworfenen Antworten |
| API-, Kontingent- und Netzwerkfehler | Prüft HTTP-Status und Fehlercodes, fehlerhafte Antwortdaten und Geheimhaltung der Anbietermeldung |
| Grenzen und Abbrüche | Prüft ungültige Eingaben ohne API-Aufruf, blockierte, leere und abgeschnittene Antworten, Abbruchsignal und Timeout vor bzw. nach Beginn der Antwort |
| Optionaler Schlüssel | Prüft deaktivierten Client ohne ausgehenden Aufruf. Playwright prüft die bestehende Anwendung ohne Schlüssel. |
| Tatsächliche Verbindung | Der getrennte Befehl `npm run test:gemini:live` prüft Text und Bilder direkt bei Google. |

`npm test` startet die simulierten API-Tests und die vorhandenen Node-Tests.
Für den Red-Green-Nachweis liefen dieselben zehn Tests mit
`node --test test/ai.test.mjs` vor und nach der Umsetzung. Der erste Lauf
zeigte zehn fachliche Fehlschläge, darunter fehlende Fehlercodes und fehlende
Text-, Bild- und Token-Ergebnisse. Der zweite Lauf bestand alle zehn Tests.
Zwei Mutationen in einer temporären Kopie bestätigten, dass die Tests ein
fehlendes zweites Bild sowie einen falschen Gesamt-Tokenwert erkennen.

`npm run test:e2e` führt die Browserregression in Desktop Chromium, Desktop
Firefox, Desktop WebKit und dem iPad-Profil aus. Der lokale HTML-Bericht liegt
unter `playwright-report/index.html` und lässt sich mit
`npm run test:e2e:report` öffnen. GitHub Actions führt die Node- und
Playwright-Suite mit den vorhandenen Einstellungen aus und stellt den Bericht
als Artefakt `playwright-report` bereit. Beide Suiten laufen ohne API-Key und
ohne Anfrage an Gemini.

Lokal bestanden alle 21 Node-Tests. Der vollständige Playwright-Lauf bestand
71 von 72 Tests. Im Chromium-Test BACK-01 meldete der Trace
`ERR_NETWORK_CHANGED` beim Laden von `tags.js` und `learning.js`. Alle
drei gezielten Wiederholungen bestanden. Der Wiederholungsbericht liegt unter
`playwright-report/gemini-retry/index.html`.

```bash
PLAYWRIGHT_HTML_OUTPUT_DIR=playwright-report/gemini-retry npm run test:e2e -- \
  --project=chromium --grep BACK-01 --repeat-each=3 --output=test-results/gemini-retry
```

Der tatsächliche Verbindungstest mit `gemini-3.1-flash-lite`, konfiguriert über
`GEMINI_MODEL` in `.dev.vars`, war erfolgreich. Aufrufe mit
`gemini-3.8-flash` schlugen fehl. Zusätzlich wurde der Verbindungstest mit
simuliertem Fetch für beide Anfragen ausgeführt. GitHub Actions wurde für die
lokale Abnahme nicht ausgeführt.
