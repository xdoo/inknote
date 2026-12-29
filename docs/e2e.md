# Automatisierte Abnahme mit Playwright

## Bestandsaufnahme

Vor der Einführung enthielt das Repository elf Node.js-Tests in
[`test/learning.test.mjs`](../test/learning.test.mjs). Sie prüfen mit
`fake-indexeddb` vor allem die Lernbereichshierarchie, ältere Datenformate,
Tag- und Bildpersistenz, Backup und die Synchronisierung mit einem simulierten
Transport. Sie laufen weiterhin über `npm test`. Im versionierten Stand gab
es manuelle Browserprüfungen im README und keine dauerhaft hinterlegten
Browsertests. Der vorhandene Deployment-Workflow bleibt eigenständig.

## Lokal starten und testen

Alle Befehle im Stammverzeichnis des Feature-Branches ausführen. Für die
automatisierten Tests sind Node.js 22 oder neuer und npm vorgesehen.

```bash
npm ci
npm test
npx playwright install chromium firefox webkit
npm run test:e2e
```

Auf unterstützten Linux-Systemen installiert
`npx playwright install --with-deps chromium firefox webkit` bei Bedarf auch
die Systembibliotheken. Für sichtbare Läufe ist eine grafische Sitzung nötig.

| Zweck | Befehl |
| --- | --- |
| Ein Projekt | `npm run test:e2e -- --project=webkit` |
| Ein Akzeptanzkriterium | `npm run test:e2e -- --project=ipad --grep PDF-01` |
| Eine Testdatei | `npm run test:e2e -- e2e/material.spec.mjs` |
| Sichtbarer Browser | `npm run test:e2e -- --headed --project=chromium --grep IMG-01` |
| HTML-Report öffnen | `npm run test:e2e:report` |
| Fehlernachweis wiederholen | `npm run test:e2e:mutations` |
| Einzelne Mutation prüfen | `npm run test:e2e:mutations -- PDF-01` |

Playwright schreibt den HTML-Report nach `playwright-report/`. Bei Fehlern
liegen Screenshots und Traces zusätzlich in `test-results/`. Ein Trace kann
aus dem Report oder mit `npx playwright show-trace <trace.zip>` geöffnet
werden. Beide Ordner sind von Git ausgeschlossen. Ein neuer Lauf ersetzt die
bisherigen Ergebnisse. In GitHub Actions laufen Node- und Browsertests bei
Pull Requests und Pushes auf `main`. Fehler lassen den Job scheitern.
Das Artefakt `playwright-report` enthält die verfügbaren Reports und
Fehlerdiagnosen für 14 Tage.

Der Server kopiert die App und Pages Functions in ein temporäres Verzeichnis.
Wrangler lädt dort `schema.sql` in eine frische lokale D1-Datenbank. Jeder Test
erhält eigenen Browser-Speicher. Backup und Synchronisierung verwenden
zusätzliche unabhängige Browser-Kontexte. Testkonten und Eingabedateien
entstehen im Lauf. Externe Schriftdateien sind für die Prüffälle entbehrlich
und werden auf Browserebene blockiert. Die Anwendung und ihr Service Worker
laufen regulär.
Der Testserver nutzt standardmäßig `127.0.0.1:18801` und wird beim Ende des
Laufs mit seiner Prozessgruppe beendet. Der GitHub-Actions-Job wird nach 20
Minuten beendet, falls ein Testlauf festhängt. Der zuletzt geprüfte CI-Lauf
beendete Playwright nach 6 Minuten und 44 Sekunden erfolgreich. Die zunächst
veraltete Anzeige des laufenden Jobs kam von der verzögerten Aktualisierung
des GitHub-Status. Ein anderer freier Testport ist über
`INKNOTE_E2E_PORT` wählbar. Bei einem Konflikt bricht der Start ab.

Für die **manuelle Abnahme** im selben Verzeichnis nach `npm ci` die lokale
Datenbank mit `npm run db:local` vorbereiten, mit `npm run dev` starten und
[http://localhost:8801](http://localhost:8801) öffnen.

Für Kameraerfassung siehe die [fachliche Abnahme zu 2.2.4](material-camera.md).

## Akzeptanzkriterien und Prüffälle

Die IDs in den Testtiteln sind mit `--grep` filterbar. Die Prüffälle
verwenden die Oberfläche für Benutzervorgänge und lesen für ausgewählte
Nachweise den dauerhaft gespeicherten Zustand.

| Test | Fachliches Resultat |
| --- | --- |
| [LB-01](../e2e/learning.spec.mjs) | Gleichnamige Fächer liegen unter verschiedenen Schuljahren. Eine im Fach erstellte Notiz bleibt nach Neuladen dem richtigen Fach zugeordnet. Umbenennen betrifft das gewählte Fach. Abbruch bewahrt das Schuljahr. Bestätigtes Löschen entfernt nur den betroffenen Zweig und erhält die Notiz samt Inhalt ohne Fachzuordnung. |
| [LM-01](../e2e/learning.spec.mjs) | Ein leerer Titel wird abgewiesen. Material kann im Fach angelegt und bearbeitet werden. Die geänderte Kategorie überlebt Neuladen. Löschen entfernt den Eintrag und speichert einen Löschmarker. |
| [TAG-01](../e2e/learning.spec.mjs) | Groß- und Kleinschreibung erzeugt keinen zweiten Tag. Notiz und Material teilen denselben Katalog. Umbenennen auf einen vorhandenen Namen scheitert. Ein gültiger Name erscheint nach Neuladen bei beiden Einträgen. Löschen entfernt ihn aus der Anzeige und hinterlässt einen Löschmarker. |
| [IMG-01](../e2e/material.spec.mjs) | Mehrere gültige Bilder werden gespeichert und nach Neuladen angezeigt. Eine defekte Datei wird gemeldet. Die Vorschau zeigt das richtige Bild, begrenzt die Navigation und setzt den Zoom beim Bildwechsel zurück. Auf dem iPad-Profil werden Vorschau und Vergrößerung auch per Touch ausgelöst. |
| [IMG-02](../e2e/material.spec.mjs) | Ohne Auswahl ist Löschen deaktiviert. Alle auswählen, abwählen und gezielt mehrfach auswählen ergibt den erwarteten Zustand. Abbruch erhält alle Bilder. Nach Bestätigung bleiben nur die nicht ausgewählten Bilder gespeichert. |
| [IMG-03](../e2e/material.spec.mjs) | Der Datei-Drop importiert die Bilder. Desktop-Pointer-Drag und Tastatursortierung im iPad-Profil ändern die gespeicherte Reihenfolge. Eine Bewegung über den Anfang hinaus und ein abgebrochener Desktop-Drag erhalten sie. Der Papierkorb beim Ziehen entfernt genau das abgeworfene Bild. |
| [PDF-01](../e2e/material.spec.mjs) | Ein defektes PDF ändert das Material nicht. Ohne Auswahl ist Importieren deaktiviert. Abbruch speichert keine Seite. Eine Teilauswahl importiert anhand unterscheidbarer Seitenproportionen nachweislich nur Seite 1 und 3 in Originalreihenfolge. |
| [REG-01](../e2e/regression.spec.mjs) | Eine gezeichnete Linie kann rückgängig gemacht und wiederholt werden. Titel und Strichdaten sind nach erneutem Öffnen vorhanden. |
| [REG-02](../e2e/regression.spec.mjs) | Suche und Favoriten filtern Notizen. Kontextmenü und Papierkorb erlauben Wiederherstellung und endgültiges Löschen. Abbrechen erhält die Notiz. Wiederherstellung erhält Text und berechnete Summe. Endgültiges Löschen entfernt die Notiz und ihren Inhalt. |
| [REG-03](../e2e/regression.spec.mjs) | Eine Rastervorlage erzeugt zwei Seiten im gewählten Ordner. Das Verschieben ins Schulfach ändert nach Neuladen die Zuordnung und erhält den vollständigen Notizkörper. |
| [BACK-01](../e2e/storage.spec.mjs) | Ein Backup enthält Hierarchie, Notiztext und Bilddatei. Ein fremdes Format wird abgewiesen. Import in einen leeren Kontext stellt Hierarchie, Bild und Notiz nach Neuladen wieder her. |
| [OFF-01](../e2e/storage.spec.mjs) | Nach Aktivierung des Service Workers lässt sich die App ohne Netzwerk neu laden. Eine offline geänderte Notiz bleibt nach einem weiteren Offline-Neuladen gespeichert. |
| [SYNC-01](../e2e/storage.spec.mjs) | Zwei getrennte Sitzungen desselben lokalen Kontos übertragen Notiz, Grafikdatei, eine Änderung in Gegenrichtung und das Löschen eines Materials über die reale Pages-API und D1. |

## Abnahmelauf vom 29. Dezember 2026

| Profil | Headless bestanden |
| --- | --- |
| Chromium Desktop | 13 von 13 |
| Firefox Desktop | 13 von 13 |
| WebKit Desktop | 13 von 13 |
| WebKit mit emuliertem iPad Pro 11 | 13 von 13 |

Der vollständige lokale Lauf mit Node.js 22.16 und Playwright 1.66.1
bestand mit 52 von 52 Ausführungen. Der sichtbare iPad-Stichprobenlauf
unter Xvfb bestand für Tag-Verwaltung, Papierkorb und Vorlagenordner.
Die elf Node.js-Tests bestanden. Der manuelle Start lieferte für die
App und `/api/config` jeweils HTTP 200. Der Workflow ist im Branch
hinterlegt und wurde noch nicht auf GitHub ausgeführt.

## Gezielte Fehlerprüfung

Der Mutationslauf führt jeden ausgewählten Test einmal unverändert und einmal
mit einer gezielten Änderung in einer temporären Kopie aus. Er akzeptiert das
Ergebnis nur, wenn der unveränderte Test erfolgreich ist und der veränderte
Test an der erwarteten fachlichen Prüfung scheitert. Syntaxfehler, fehlerhafter
Serverstart und fehlende Tests zählen nicht als Nachweis. Die Kopie wird
anschließend entfernt. Bei der Abnahme bestand jeder der 13
unveränderten Chromium-Tests und scheiterte mit der zugeordneten Mutation
an der erwarteten Prüfung. Die Mutationskopien wurden entfernt. Der
Versionsvergleich mit `main` bestätigt den unveränderten Anwendungscode.

| Test | Eingebrachter Fehler und erwarteter Nachweis |
| --- | --- |
| LB-01 | Löschen des Schuljahres lässt die tote Fachreferenz stehen. Die Notiz muss ohne Fachzuordnung gespeichert sein. |
| LM-01 | Materialbearbeitung behält die bisherige Kategorie. Die erwartete neue Kategorie erscheint nicht. |
| TAG-01 | Ein bestehender Tag-Name kann erneut vergeben werden. Die erwartete Fehlermeldung bleibt aus. |
| IMG-01 | Ein Wechsel zum nächsten Bild behält die Vergrößerung. Die erwartete Rückkehr zur eingepassten Darstellung bleibt aus. |
| IMG-02 | Die bestätigte Mehrfachlöschung entfernt nur ein ausgewähltes Bild. Gespeichert bleiben zu viele Bilder. |
| IMG-03 | Das gezogene Bild wird wieder an der alten Position eingesetzt. Die geladene Bildreihenfolge bleibt falsch. |
| PDF-01 | Der Import nimmt die ersten zwei Seiten. Die Proportionen der gespeicherten Seiten entsprechen nicht Seite 1 und 3. |
| REG-01 | Wiederholen ändert nur den Verlauf. Der gespeicherte Strich fehlt nach dem Öffnen. |
| REG-02 | Wiederherstellen lässt die Notiz im Papierkorb. Sie verschwindet dort nicht. |
| REG-03 | Verschieben belässt die Notiz im bisherigen Ordner. Dort dürfte sie nach dem Verschieben nicht mehr erscheinen. |
| OFF-01 | Navigationen umgehen den Cache des Service Workers. Beim Ausfall des lokalen Ursprungsservers scheitert das Neuladen. |
| SYNC-01 | Die Synchronisierung überspringt das Hochladen lokaler Änderungen. Die Notiz fehlt in der zweiten Sitzung. |
| BACK-01 | Der Export lässt Materialbilder weg. Die Bilddatei fehlt im Backup. |

## Grenzen der automatisierten Abnahme

- Playwrights WebKit läuft in frischen temporären Browserprofilen. Der native
  IndexedDB-Test mit einem Blob schlug im flüchtigen WebKit-Kontext auf
  diesem Linux-System fehl und gelang im neuen Profil. Das Profil wird nach
  jedem Test entfernt. [WebKit-Fehlerbericht zu IndexedDB und Blob](https://bugs.webkit.org/show_bug.cgi?id=188438)
- Der Offline-Test unterbricht einen lokalen HTTP-Proxy nach Aktivierung des
  Service Workers. So kann der Browser seine Offline-Antwort liefern, während
  die API nachweislich unerreichbar ist. Getestet wird der Ausfall des
  App-Ursprungs. [Playwright-Fehlerbericht zu Offline-Emulation und Service Workern](https://github.com/microsoft/playwright/issues/42775)
- Das iPad-Profil emuliert Bildschirm, User Agent und Touch. Echter Apple
  Pencil, native Dateiauswahl, Drag-and-drop aus anderen Apps und
  Mehrfingergesten auf Hardware bleiben manuell. Der Datei-Drop verwendet
  im Test einen synthetischen `DataTransfer`. Beim Ziehen in den Papierkorb
  verwendet die Suite Pointer-Eingaben.
- Google-Anmeldung, Google Drive, physische Kamera, Mikrofon und die produktive
  Cloudflare-Umgebung bleiben außerhalb dieser lokalen Suite. Die
  Synchronisierung ist für zwei Sitzungen desselben Kontos abgedeckt.
  Konflikte bei gleichzeitiger Bearbeitung und längerfristiges Wiederanlaufen
  nach Verbindungsabbruch sind keine eigenen E2E-Fälle. Datenmigrationen aus
  Altbeständen bleiben in den Node-Tests abgedeckt.
