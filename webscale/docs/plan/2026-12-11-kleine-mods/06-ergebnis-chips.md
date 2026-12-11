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
