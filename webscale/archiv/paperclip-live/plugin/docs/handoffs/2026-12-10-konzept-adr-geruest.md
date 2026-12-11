# Übergabe 2026-12-10: Konzept, ADR 0001 und Plugin-Gerüst (WEB-48)

## Was gemacht wurde

- Gerüst mit `paperclipai plugin init` (Vorlage `default`, Kategorie `ui`), Abhängigkeit auf npm `@paperclipai/plugin-sdk@2026.1207.0` gepinnt, pnpm. Build, Typprüfung und Tests laufen.
- Gerüst auf die Entscheidung reduziert: Manifest mit nur `ui.detailTab.register` und dem Reiter `live` für Aufgaben. Worker und UI sind Platzhalter.
- Probe-Test `tests/probe/worker-log-access.spec.ts`: Worker kann die Protokolldatei technisch lesen, keine Capability deckt das ab.
- Prüfungen mit Belegen aus dem ausgelieferten Paperclip-Code: `docs/research/2026-12-10-pruefungen-live.md`.
- ADR 0001: `docs/adr/0001-live-datenquelle-slots-kanban.md` (API statt Datei, `detailTab`, Polling, Kanban-Varianten, Capabilities, Maskierung).
- Plan V1 in 9 Aufgaben plus Phase 2: `docs/plan/2026-12-10-live-v1.md`.

## Was aufgefallen ist

- `paperclipai plugin init` funktioniert mit der per npm installierten CLI nicht ohne Weiteres: Es erwartet einen Checkout des Paperclip-Monorepos und baut dort `packages/shared` (`Package package.json not found at ~/.paperclip/cli/installs/npm/packages/shared/package.json`). Umgehung: `--sdk-path` auf eine Kopie der veröffentlichten Pakete (`@paperclipai/plugin-sdk` und `@paperclipai/shared` aus `~/.paperclip/cli/current/node_modules/@paperclipai/`) unter `<tmp>/packages/plugins/sdk` und `<tmp>/packages/shared`, Build-Skript dort auf `true`. Danach im Gerüst die `file:`-Tarballs durch die npm-Version ersetzt.
- pnpm 12 blockiert Build-Skripte. `pnpm-workspace.yaml` erlaubt nur `esbuild`.
- Die Log-API maskiert Secrets serverseitig (`redactForRun`), die Datei nicht. Hauptgrund für die API.
- Jeder Prozess des Benutzers `agent`, also auch jeder Agent-Lauf, kann die rohen Protokolle aller Läufe unter `data/run-logs/` lesen (Modus 0600, aber gleicher Benutzer). Betrifft nicht das Plugin, Hinweis an Sven.
- Das Claude-Protokoll enthält pro Werkzeugergebnis ein strukturiertes `tool_use_result` (Bash: `stdout`, `stderr`, `interrupted`. Write und Edit: `filePath`, `structuredPatch`, `originalFile`). Damit braucht der Diff voraussichtlich keine eigene Bibliothek.
- Bei `limitBytes` kann die letzte Zeile abgeschnitten sein.
- Das Gerüst hat keinen Linter. Ich habe keinen ergänzt (keine unbegründeten Abhängigkeiten). Vorschlag: mit Aufgabe 1 des Plans Biome oder ESLint einführen, wenn Cheff zustimmt.

## Was offen bleibt

- Entscheidung K1 (Kanban über `appShellOverlay` und internen localStorage-Schlüssel, zweite Capability `ui.action.register`): Cheff mit Vincent.
- Funktionswunsch K3 an Paperclip (Standardansicht als Einstellung) ist noch nicht gestellt.
- Review ADR: Paula (Inhalt, lokale Prüfung), Sven (Capabilities, Maskierung).
- UI-Entwurf von Lena vor Aufgabe 6.

## Was für die nächste Sitzung wichtig ist

- Start mit Aufgabe 0 im Plan (Fixtures). Fixtures nur über die API laden, maskieren, Sven prüfen lassen.
- Die Fundstellen im Host-Code hängen an Paperclip 2026.1207.0. Nach einem Update die Suchbegriffe aus den Belegen erneut prüfen.
- Lokale Prüfung: `pnpm install && pnpm build && pnpm typecheck && pnpm test`.
