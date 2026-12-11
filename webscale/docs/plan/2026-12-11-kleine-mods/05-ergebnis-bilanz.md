# K4 Ergebnis-Bilanz auf Karten

## Was
Eine Fußzeile auf der Karte fasst zusammen, was die Aufgabe hervorgebracht hat, nur Teile mit Inhalt:
- Arbeitsergebnisse nach Art: "3 Entwürfe", "1 PR", "2 Links" (aus `issue_work_products`, Art und Status)
- Dateiänderungen, falls es welche gibt: "4 Dateien +120 −30"
- offene Freigaben (K8), Kosten (K6)

## Referenzen
- `packages/db/src/schema/issue_work_products.ts` und vorhandene Anzeige der Arbeitsergebnisse in der Aufgabe
- Patch 0003 (`edit-diffs.ts`) für Dateizahlen
- Board-Karte

## Wie entwickeln
1. Test: Zusammenfassung aus Arbeitsergebnissen ohne Dateien (Social-Media-Fall) und mit Dateien (Code-Fall).
2. Daten gebündelt für die Liste laden, nicht pro Karte. Dateizahlen nur, wenn sie ohne Protokoll-Download verfügbar sind, sonst weglassen und im Plan notieren.

## Wie prüfen
- Tests grün, Labor-Screenshot mit einer Social-Media-Aufgabe und einer Code-Aufgabe.

## Notiz nach der Umsetzung (2026-12-11)

- Sammelroute `issues/outcomes` (bis 200 Ids, Sichtbarkeit wie `issues/summaries`), eine Anfrage pro Board.
- Dateizahlen kommen aus den Metadaten von PR und Commit, ohne Protokoll-Download. Fehlen sie, bleibt der Teil weg.
- Kosten stehen seit K6 schon auf der Karte, Freigaben folgen mit K8. Die Fußzeile zeigt nur Ergebnisse, und nur die eigenen der Aufgabe.
- Messung: `webscale/docs/messungen/2026-12-11-k4-ergebnis-bilanz.md`.
