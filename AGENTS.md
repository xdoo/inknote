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
