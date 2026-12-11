# K5 Ergebnis-Chips im Chat

## Was
Werkzeugaufrufe mit klarem Ergebnis bekommen im Chat einen kleinen Chip: grün bei Erfolg, rot bei Fehler, mit kurzer Aussage. Allgemein:
- Connector-Werkzeuge (MCP): Name der Aktion und Erfolg/Fehler, etwa "Notion: Seite angelegt", "Gmail: Fehler"
- HTTP-Abrufe: Statuscode
- Tests (vitest, jest, pytest, playwright, go): "212 bestanden, 3 fehlgeschlagen", Erkenner aus dem früheren Plugin-Stand übernehmen
- Befehle: Exit-Code (schon da)

## Referenzen
- `ui/src/components/task-chat/TaskChatInlineChanges.tsx` (Patch 0003)
- früherer Plugin-Code `src/ui/model/tests.ts` im Repo `tetrxs/paperclip-live`, Branch `feat/live-tab`, Stand `18be7e5`
- `tool-taxonomy.ts`

## Wie entwickeln
1. Tests je Erkenner mit echten Ausgaben.
2. Unbekannte Werkzeuge bekommen keinen Chip statt eines geratenen.

## Wie prüfen
- Tests grün, Labor-Screenshot mit Connector-Aufruf, Test-Lauf und fehlgeschlagenem Befehl.

## Anpassung beim Bauen (2026-12-11)
- Exit-Code war schon da, kein eigener Chip.
- Verbindungsaufrufe lagen drei Klicks tief in der Aktivitätsansicht. Aufrufe, die etwas ändern oder scheitern, stehen deshalb jetzt als eigene Karte direkt im Chat, reine Leseaufrufe bleiben verborgen.
- Der Testerkenner wurde per `gh api` aus `tetrxs/paperclip-live` gelesen und übernommen, ohne das Repo einzubinden.
- Beschriftung Englisch wie die übrige Oberfläche („212 passed, 3 failed“, „Gmail · failed“).
- Messung: `webscale/docs/messungen/2026-12-11-k5-ergebnis-chips.md`.
