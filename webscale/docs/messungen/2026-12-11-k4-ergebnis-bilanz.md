# Messung K4 Ergebnis-Bilanz auf Karten (2026-12-11)

Branch: `feat/outcome-summary`. Labor wie bei K6, zusätzlich `webscale/lab/measure.mjs ergebnisse --count 2 --label k4probe` und `--count 4 --label k4` (6 von 6 erledigt, zusammen 0,133785 $). Das neue Szenario `ergebnisse` wechselt zwischen zwei Arten von Arbeit:
- Social Media (Mia): drei Entwürfe als Dokumente, zwei Bilder als Anhang, ein Vorschau-Link als Arbeitsergebnis.
- Code (Emil): ein Pull Request mit 4 geänderten Dateien, +120 −30.

Dafür können die geskripteten Agenten jetzt Dokumente schreiben, Dateien anhängen und Arbeitsergebnisse anlegen (`document`, `attachment`, `workProduct` in `fake-claude.mjs`), über dieselben Routen wie echte Agenten.

Gemessen mit `webscale/lab/outcomecheck.mjs`: öffnet das Board unter Tasks und prüft jede sichtbare Karte gegen die Einzelrouten, die Paperclip schon hatte (`/issues/:id/documents`, `/attachments`, `/work-products`). Vorher: UI aus `2b9468bf5` (Stand nach K6), gleiche Daten.

## Was es vorher schon gab

- Arbeitsergebnisse (`issue_work_products`) mit Art und Status, bei Pull Requests und Commits mit Dateizahlen in den Metadaten (`changedFiles`, `additions`, `deletions`). Damit gibt es Dateizahlen ohne Protokoll-Download.
- Dokumente (`issue_documents`) und Anhänge (`issue_attachments`). Paperclip legt zu jedem hochgeladenen Anhang automatisch ein Arbeitsergebnis der Art `artifact` an. Die Bilanz zählt das nur einmal.
- Ein Systemdokument `continuation-summary`, das Paperclip selbst schreibt. Es zählt nicht als Ergebnis (`isSystemIssueDocumentKey`).
- Alles nur pro Aufgabe abrufbar. Für die Sichtbarkeit vieler Aufgaben auf einmal gab es `/companies/:id/issues/summaries` (Leserechte, private Aufgaben, verborgene Aufgaben). Die neue Route nutzt genau diese Prüfung.

## Abweichungen vom Plan

- Neue reine Leseroute `GET /companies/:id/issues/outcomes?ids=…` (bis 200 Ids, Sichtbarkeit serverseitig in 50er-Blöcken wie bei `summaries`). Kein Schema, keine Migration.
- Die Fußzeile zeigt nur Ergebnisse. Kosten stehen schon seit K6 in der Zeile darüber, offene Freigaben kommen mit K8.
- Nur die eigenen Ergebnisse der Aufgabe, nicht die der Unteraufgaben. Bei Kosten ist die Summe mit Unteraufgaben sinnvoll, bei Ergebnissen würde eine Leitungsaufgabe sonst alles ihrer Kollegen doppelt zeigen.
- Beschriftung auf Englisch wie die übrige Oberfläche: „3 docs · 2 images · 1 preview“, „1 PR · 4 files +120 −30“.

## Szenarien

1. Board unter Tasks: Wie viele Karten mit Ergebnissen zeigen diese an, und stimmen Dokument- und PR-Zahl?
2. Wie viele Klicks bis „was hat diese Aufgabe hervorgebracht“?
3. Wie viele Anfragen kostet das?

## Ergebnis

| Kennzahl | Vorher (2 Durchläufe) | Nachher (2 Durchläufe) |
|---|---|---|
| Sichtbare Karten | 20 / 20 | 20 / 20 |
| davon mit Ergebnissen laut Einzelrouten | 6 / 6 | 6 / 6 |
| davon mit Bilanz auf der Karte | 0 / 0 | 6 / 6 |
| Abweichungen (Zahl falsch, fehlt, zu viel) | 6 / 6 (fehlt) | 0 / 0 |
| Klicks bis „was kam heraus“ | 1 (Aufgabe öffnen, Ergebnisbereich suchen) | 0 |
| API-Anfragen Board | 39 / 39 | 40 / 40 |
| Konsolenfehler | 0 | 0 |

Ein erster Nachher-Durchlauf brauchte 42 Anfragen statt 40: Das Board hat 101 Aufgaben, die Route nahm anfangs höchstens 50 Ids, also drei Anfragen. Danach nimmt die Route bis 200 Ids und prüft die Sichtbarkeit selbst in Blöcken, jetzt ist es eine Anfrage.

Gezeigte Bilanzen (Nachher):
- Social: „3 docs · 2 images · 1 preview“ (LAB-96, LAB-98, LAB-100)
- Code: „1 PR · 4 files +120 −30“ (LAB-97, LAB-99, LAB-101)

Tokens und Kosten der Agenten: unverändert, die Mod zeigt nur an.

## Tests

- Server: `issue-outcomes.test.ts` mit eingebetteter Datenbank (Social-Fall, Code-Fall, Systemdokument, doppelte Anhänge, archivierte Ergebnisse, fremde Firma), `issue-outcomes-routes.test.ts` (verborgene, private, fremde und unbekannte Ids bleiben unsichtbar; 200 Ids gehen, 201 nicht; falsche Ids 400; Agenten ja, Task-Bridge-Schlüssel 403). OpenAPI-Routen, Routen-Zensus und Summaries-Tests weiter grün.
- UI gesamt: 627 Dateien, 7558 grün, 1 übersprungen (K6: 7551). Typecheck aller Pakete grün.
- UI: `outcome-label.test.ts` (5), Board-Fußzeile in `KanbanBoard.live.test.tsx` (2). Alle zuerst rot, dann grün.

## Screenshots

- `webscale/docs/screenshots/k4-nachher-done-hell.png`, `k4-nachher-done-dunkel.png`: Spalte Done mit Bilanz.
- `webscale/docs/screenshots/k4-nachher-done-dark-narrow.png`: schmal und dunkel.
- `webscale/docs/screenshots/k4-vorher-done-hell.png`: vorher, nur Kosten.

## Bewertung

Besser: Auf einen Blick sieht man, was eine Aufgabe hervorgebracht hat, gleich ob Text, Bilder oder Code, für eine zusätzliche Anfrage.

## Offene Schwächen

- Listenansicht (IssuesList) ohne Bilanz, wie bei K6.
- Dateizahlen gibt es nur, wenn ein PR oder Commit sie mitbringt. Änderungen ohne Arbeitsergebnis (nur im Laufprotokoll) zählen nicht.
- Auf schmalen Bildschirmen sind die Board-Spalten breiter als der Bildschirm (schon vorher so).
