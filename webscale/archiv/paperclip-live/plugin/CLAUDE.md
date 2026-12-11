# paperclip-live

Eigenes Paperclip-Plugin "Live" (Arbeitstitel). Zeigt in jeder Aufgabe, wie ein Agent wirklich arbeitet: Dateiänderungen als Diff-Karten, Terminal-Befehle mit Ausgabe und Exit-Status, Zwischentexte, live aktualisiert. Zusätzlich Kanban als Standardansicht.

Ziel Paperclip: 2026.1207.0, SDK `@paperclipai/plugin-sdk` 2026.1207.0, Gerüst über `paperclipai plugin init`.

## Lies zuerst
1. `docs/progress.md`: Stand und offene Punkte
2. die letzte Datei in `docs/handoffs/`
3. betroffene ADRs in `docs/adr/`

## Befehle
```bash
pnpm install
pnpm build && pnpm typecheck && pnpm test
pnpm test:e2e   # Browser-Test, braucht Chrome (PLAYWRIGHT_CHROME)
```
Entscheidungen: `docs/adr/`. Plan: `docs/plan/`. Feature-Module: `docs/features/`.

## Leitplanken
- Der Reiter "Live" bleibt lesend und ändert nie Aufgaben oder Läufe (ADR 0001).
- Worker-Funktionen sind Feature-Module unter `src/features/<id>/` (ADR 0002, Anleitung `docs/features/README.md`). Kein Modul ändert Status oder Zuständigkeit einer Aufgabe, außer eine ADR erlaubt es.
- Quelle der Details: Laufprotokoll (NDJSON, `GET /api/heartbeat-runs/{runId}/log`, Claude stream-json). Erst klären, ob der Worker die Protokolldatei lesen darf, sonst über die API.
- Secrets (Tokens, Env-Werte, Schlüssel) vor jeder Anzeige maskieren. Sven prüft Maskierung und Capabilities. Möglichst wenige Capabilities.
- Design: wie ein Teil von Paperclip. Komponenten und CSS-Variablen aus dem Plugin-SDK, Hell- und Dunkelmodus. Lena entwirft die UI vorher.
- Testgetrieben. Parser mit echten Beispielprotokollen als Fixtures (vorher maskieren), UI mit Browser-Test.
- Auf der echten Instanz wird erst nach Vincents "Go" installiert.

## Roadmap
Version 1 (umgesetzt, ADR 0003): Panel "Live" im Aufgabenverlauf (taskDetailView) und Reiter "Live" (detailTab, klassische Ansicht), Datei-Karten mit Diff (auch aus Bash), Befehl-Karten, Zwischentexte, Live-Updates, Kopfzeile pro Lauf, Kanban als Standard (nur wenn noch keine eigene Wahl im localStorage, wirkt nicht in der neuen Aufgabenübersicht).
Version 2 (erst nach V1): Live-Status auf Kanban-Karten, Screenshot-Galerie, Kosten pro Aufgabe, Übergabe-Zeitleiste.

Feature-Module (unabhängig von V1): `mention-wake` (erwähnte Agenten antworten).

## Git
- Nie direkt auf main. Branch und Pull Request, Squash-Merge durch Cheff.
- Conventional Commits (feat:, fix:, docs:, refactor:, test:, chore:), Englisch.
- Code, Kommentare, Branch-Namen, PR-Titel auf Englisch. Doku und Übergaben auf Deutsch.
- Review: Paula immer, Lena bei Oberfläche, Sven bei Rechten/Secrets/CI.
- GitHub Actions laufen wegen Zahlungsproblem nicht: Paulas lokale volle Prüfung ersetzt die CI.

## Ressourcen
Shared Server: lange Befehle mit `nice -n 10` und `timeout`. Nur projektlokal installieren. Ports per Umgebungsvariable.
