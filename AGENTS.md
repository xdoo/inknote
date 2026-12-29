# Entwicklungsrichtlinien

## Git-Workflow

- Jeder Entwicklungsauftrag erfolgt in einem eigenen Feature-Branch auf Basis des aktuellen main-Branches.
- Bestehende lokale Änderungen dürfen nicht verloren gehen.
- Git-Operationen, Commits, Tests und notwendige Installationen erfolgen selbstständig.
- Nach Abschluss der Umsetzung ist der Entwicklungsstand zu committen und zur fachlichen Abnahme bereitzustellen.
- Dokumentiere, wie die Umsetzung lokal gestartet und getestet werden kann.
- Warte anschließend auf meine ausdrückliche Freigabe.
- Erst nach meiner Freigabe darf der Feature-Branch nach main gemergt werden.
- Nach dem Merge ist main selbstständig nach GitHub zu pushen.
- Überprüfe anschließend den erfolgreichen Merge und Push.

## Entwicklungsgrundsätze

- Bestehende Funktionalität muss erhalten bleiben.
- Bestehende Komponenten sollen möglichst wiederverwendet werden.
- Vermeide unnötige technische Komplexität.
- Beschränke die Umsetzung auf den jeweiligen Entwicklungsauftrag.
- Neue Benutzeroberflächen sind deutschsprachig.
- Führe automatisierte Tests durch.
- Dokumentiere nicht durchgeführte Tests, bekannte Einschränkungen und offene Probleme.

## Entwicklungsserver und Testprozesse

- Vor dem Start eines Entwicklungsservers ist zu prüfen, ob bereits eine Instanz läuft oder benötigte Ports belegt sind.
- Es dürfen keine parallelen Entwicklungsserver auf denselben Ports gestartet werden.
- Nach Abschluss der automatisierten Tests und Browsertests sind sämtliche selbst gestarteten Entwicklungsserver und zugehörigen Kindprozesse vollständig zu beenden.
- Bei Wrangler ist insbesondere sicherzustellen, dass keine zugehörigen Node-, Wrangler- oder workerd-Prozesse weiterlaufen.
- Das alleinige Beenden eines portbelegenden Kindprozesses ist nicht ausreichend.
- Vor der Übergabe zur fachlichen Abnahme ist zu überprüfen, dass die Ports 8801 und 9229 frei sind.
- Fremde Prozesse dürfen nicht ohne Rücksprache beendet werden.
- Zur fachlichen Abnahme sind das korrekte Arbeitsverzeichnis, der Startbefehl und die lokale URL anzugeben.
- Die Anwendung muss sich zur Abnahme ohne manuelle Prozessbereinigung starten lassen.

## Automatisierte Abnahme

- Leite automatisierte Tests aus den fachlichen Akzeptanzkriterien ab und ordne jedes Kriterium den zugehörigen Tests zu. Halte Lücken und Gründe nachvollziehbar fest.
- Ergänze für neue Funktionen und Fehlerkorrekturen einen Red-Green-Nachweis, soweit technisch möglich. Zeige zuerst den erwarteten fachlichen Fehler und anschließend den erfolgreichen Lauf mit der Umsetzung.
- Prüfe bei neuen Tests die Aussagekraft der fachlichen Assertions, einschließlich relevanter Negativfälle, Grenzen, Abbrüche und persistierter Zustände. Belege die Fehlererkennung bei Bedarf durch gezielte temporäre Mutationen und entferne diese vollständig.
- Führe die relevanten automatisierten Regressionstests aus. Nutze für browserrelevante Änderungen die Playwright-Suite und prüfe betroffene Browser und Bedienprofile.
- Stelle zur fachlichen Abnahme die Befehle, Browserprofile, Ergebnisse, Testreports beziehungsweise CI-Artefakte und bekannte Lücken bereit.
