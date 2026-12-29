# Fachliche Abnahme der Kameraerfassung (2.2.4)

## Lokal starten

```bash
cd /home/claus/Projekte/hey-teacher/main
npm ci
npm run db:local
npm run dev
```

Die Anwendung läuft auf [http://localhost:8801](http://localhost:8801).
Die Live-Kamera steht auf dem Entwicklungsrechner unter `localhost` zur
Verfügung, sofern eine Kamera angeschlossen ist. Für Safari auf einem separaten
iPad die App über HTTPS mit einem auf dem iPad vertrauenswürdigen Zertifikat
aufrufen. Wrangler kann dafür im lokalen Netz mit
`npm run dev -- --ip 0.0.0.0 --local-protocol https --https-cert-path <Zertifikat> --https-key-path <Schlüssel>`
gestartet werden. Die URL lautet dann `https://<Name-aus-dem-Zertifikat>:8801`.
Alternativ lässt sich die native Fotoauswahl aus dem Kameradialog starten,
wenn die Live-Kamera nicht zur Verfügung steht. [MDN zu Kamerazugriff und sicheren Kontexten](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia#privacy_and_security)

## Manuelle Prüfschritte auf einem iPad

1. Unter **Lernbereiche** ein Schuljahr und ein Fach öffnen. Ein Lernmaterial
   mit einem vorhandenen Bild auswählen oder anlegen und ein Bild hinzufügen.
2. **Kamera öffnen** antippen und in Safari den Kamerazugriff erlauben. Im
   Hoch- und Querformat die Live-Vorschau mit der Rückkamera prüfen.
3. **Foto aufnehmen** antippen, das Bild prüfen und **Erneut aufnehmen**
   wählen. Ein Ersatzfoto aufnehmen und **Seite bestätigen** wählen. Eine
   zweite Seite aufnehmen und bestätigen. **Bilder übernehmen** antippen.
4. Beide Bilder in Aufnahmereihenfolge nach dem vorhandenen Bild erwarten.
   Seite öffnen, vergrößern, zur anderen Seite wechseln, Bilder umsortieren
   und eines löschen. Nach Neuladen die verbleibenden Bilder prüfen.
5. Die Kamera erneut öffnen, eine Seite bestätigen und eine weitere
   fotografieren. **Abbrechen** antippen und nach Neuladen prüfen, dass die
   Galerie denselben Stand hat. Prüfen, dass der Kameraindikator erlischt.
6. Den Kamerazugriff in den Safari-Website-Einstellungen verweigern und den
   Dialog erneut öffnen. Hinweis und **Gerätekamera öffnen** prüfen. In der
   nativen Fotoauswahl einmal abbrechen, danach ein Bild aufnehmen und in der
   App prüfen, bestätigen und übernehmen.

## Automatisierte Prüffälle

| Kriterium | Test und Nachweis |
| --- | --- |
| Einstieg am Lernmaterial, mehrere Seiten und Prüfung vor Übernahme | **CAM-01** öffnet die Kamera am Material mit bestehendem Bild. Der Test unterscheidet Original, Ersatz und Folgeseite anhand der Bildpixel, prüft die deaktivierte Übernahme ohne Bestätigung und liest vor dem Speichern Materialdatensatz und Assets. |
| Bestehende Galerie und Persistenz | **CAM-01** erwartet die bestätigten Seiten in Reihenfolge hinter dem bestehenden Bild. Nach Neuladen testet er Vorschau, Zoom, Navigation, Sortierung und Löschen mit erneuter Prüfung der gespeicherten IDs. **IMG-01–03** prüfen zusätzlich die übrigen Galerie-Eingaben. |
| Abbruch | **CAM-02** bricht bei einer bestätigten Seite und einer unbestätigten Vorschau ab. Er vergleicht den vollständigen Materialdatensatz und die Asset-IDs vor und nach dem Abbruch sowie nach Neuladen. Wiederöffnen startet bei null Seiten. **CAM-05** prüft, dass auch ein nach dem Schließen gelieferter Stream beendet wird. |
| Verweigerter Zugriff und fehlende Kamera | **CAM-03** simuliert verweigerten Zugriff. **CAM-04** simuliert eine fehlende Kamera. Beide prüfen Meldung, gesperrte Aufnahme und die native Fotoauswahl samt Abbruch. **CAM-04** übergibt zusätzlich ein Testbild an die native Auswahl und prüft Vorschau und Übernahme. |
| iPad-Bedienung | **CAM-01** verwendet im Profil `ipad` Touch für den Kameradialog und die Galerie. Der Test prüft auch die bevorzugte Rückkamera und dass kein Mikrofon angefordert wird. |
| Synchronisierung und Backup | **SYNC-01** prüft die übertragene Aufnahme anhand der Pixel in einer zweiten Sitzung des lokalen Kontos. **BACK-01** prüft die exportierte Bilddatei und zeigt die wiederhergestellte Aufnahme nach Neuladen in einem leeren Browserprofil an. |

```bash
npm test
npm run check
npx playwright install chromium firefox webkit
npm run test:e2e
npm run test:e2e -- --project=ipad --grep CAM-
npm run test:e2e -- --grep 'BACK-01|SYNC-01'
xvfb-run -a npm run test:e2e -- --headed --project=ipad --grep 'CAM-01|CAM-02'
npm run test:e2e:mutations -- CAM-01 CAM-02 CAM-03 CAM-04 CAM-05 BACK-01 SYNC-01
npm run test:e2e:report
```

Der Prüfserver verwendet eine separate lokale D1-Datenbank. Der HTML-Report
liegt in `playwright-report/`. Bei Fehlern liegen Traces und Screenshots
zusätzlich in `test-results/`. Hinweise zum CI-Artefakt stehen in der
[Playwright-Dokumentation](e2e.md).

## Red-Green und Mutationsprüfung

`CAM-01` scheiterte auf Basis von `main` an der erwarteten fachlichen
Prüfung „Kamera ist direkt am Lernmaterial verfügbar“. Mit der Umsetzung
sind der Einstieg, die Ersatzaufnahme und die Bildreihenfolge prüfbar.
Die Mutationsprüfung führt jede Variante in einer temporären Kopie aus und
erwartet das Scheitern an der zugeordneten fachlichen Prüfung.

| Prüffall | Eingebrachter Fehler |
| --- | --- |
| CAM-01 | Bestätigte Seiten werden in umgekehrter Reihenfolge gespeichert. |
| CAM-02 | Abbrechen gibt die bereits bestätigten Aufnahmen an die Galerie weiter. |
| CAM-03 | Verweigerter Zugriff erhält die allgemeine Meldung zur nicht verfügbaren Kamera. |
| CAM-04 | Die native Fotoauswahl fordert die rückseitige Kamera nicht an. |
| CAM-05 | Ein erst nach dem Abbruch gelieferter Stream läuft weiter. |
| BACK-01 | Ein gezielter Fehler lässt die Kameraaufnahme aus dem Backup weg. Die vorhandene Mutation lässt alle Materialbilder weg. |
| SYNC-01 | Ein gezielter Fehler lässt die Kameraaufnahme beim Upload weg. Die vorhandene Mutation überspringt das Hochladen lokaler Änderungen. |

## Prüfergebnisse vom 29. Dezember 2026

- Die vollständige Playwright-Regression bestand mit 72 von 72
  Ausführungen. Chromium Desktop, Firefox Desktop, WebKit Desktop und
  WebKit mit emuliertem iPad Pro 11 bestanden jeweils 18 Tests.
- Alle elf Node.js-Tests und die JavaScript-Syntaxprüfung bestanden.
- Der sichtbare iPad-Lauf unter Xvfb bestand für CAM-01 und CAM-02.
- Die nachgeschärften Backup- und Sync-Assertions bestanden in allen vier
  Browserprofilen (acht Ausführungen).
- Die neun ausgewählten Mutationen scheiterten jeweils an der zugeordneten
  fachlichen Prüfung. Die unveränderten Tests bestanden, und die temporären
  Kopien wurden entfernt.

## Testumgebung und Grenzen

Die App, `/api/config` und das Kameramodul waren beim manuellen lokalen
Start per HTTP mit Status 200 erreichbar. Eine separate Chromium-Stichprobe
verwendete eine virtuelle Kamera über die unveränderte Browser-Kamera-API.
Beim Bibliotheksscan, Einfügen eines Fotos und Dokumentscan im Notizeditor
wurden die erwarteten Bilder beziehungsweise Seiten mit einer simulierten
nativen Dateiauswahl gespeichert.

Die Kamera-Tests verwenden unterscheidbare künstliche Bildquellen. Chromium
und Firefox spielen dazu einen Canvas-Videostream ab. In Playwrights
Linux-WebKit ersetzt der Test die Wiedergabe und das Zeichnen des Videoframes
durch denselben Canvas, weil die native Pipeline in dieser Umgebung abstürzt.
Die Stream-Tracks, JPEG-Kodierung, Bildvorschau, Touchbedienung und Speicherung
durchlaufen weiterhin den Browsertest. Der native Berechtigungsdialog, die
Gerätekamera, die Ausrichtung beim Drehen und das Zusammenspiel mit iPadOS
sind auf einem physischen iPad zu prüfen. Die produktive Cloudflare-Umgebung
wurde nicht getestet.
