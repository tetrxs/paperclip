# K6 Kosten pro Lauf und auf der Karte

## Was
Paperclip zeigt die Kosten einer Aufgabe schon auf der Aufgabenseite. Neu: am Kopf jedes Laufs im Chat ("0,42 €") und als Summe auf der Board-Karte. Ohne Kostendaten: nichts anzeigen, nicht "0 €".

## Referenzen
- `ui/src/pages/IssueDetail.tsx` (`issueTreeCostSummary`)
- `packages/db/src/schema/cost_events.ts`, zugehörige Routen
- `ui/src/components/task-chat/TaskChatTurn.tsx` (Kopfzeile)

## Wie entwickeln
1. Prüfen, ob die API Kosten pro Lauf schon liefert. Wenn nicht, Feld in der vorhandenen Laufliste ergänzen (Vertrag in shared, server, ui gemeinsam ändern).
2. Test für Formatierung und den Fall ohne Daten.

## Wie prüfen
- Tests grün, Labor mit erzeugten Kostenereignissen.

## Notiz nach der Umsetzung (2026-12-11)

- Anzeige in US-Dollar statt Euro, weil Paperclip in USD bucht und keinen Kurs kennt.
- Der Betrag im Chat steht im Kopf der Agentenantwort, weil fertige Läufe hinter „More run output“ eingeklappt sind.
- Kartensumme einschließlich Unteraufgaben, über eine neue reine Leseroute `costs/by-issue` (eine Anfrage für alle Karten).
- Messung: `webscale/docs/messungen/2026-12-11-k6-kosten.md`.
