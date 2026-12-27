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
