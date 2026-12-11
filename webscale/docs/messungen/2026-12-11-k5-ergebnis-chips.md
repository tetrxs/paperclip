# Messung K5 Ergebnis-Chips im Aufgaben-Chat (2026-12-11)

Branch: `feat/result-chips`. Labor wie bei K4, zusätzlich `webscale/lab/measure.mjs chips --count 2 --label k5` (2 von 2 erledigt, zusammen 0,06027 $, LAB-102 und LAB-103). Im Szenario `chips` ruft der geskriptete Agent (Paul) nacheinander auf:
- einen Testlauf ohne Fehler (212 passed) und einen mit Fehlern (212 passed, 3 failed),
- einen HTTP-Aufruf mit 404,
- einen Build ohne erkennbares Ergebnis (`pnpm build`),
- eine Verbindung, die etwas ändert (Notion, erfolgreich), eine, die scheitert (Gmail), und eine reine Suche.

Gemessen mit `webscale/lab/chipcheck.mjs`: öffnet die Aufgabe, zählt sichtbare Chips beim Laden, nach einem Klick („More run output“) und nach zwei Klicks („Activity“), dazu Anfragen und Konsolenfehler. Vorher: UI aus `5c29127bd` (Stand nach K4), gleiche Daten.

## Was es vorher schon gab

- Werkzeugaufrufe mit Status (läuft, fertig, fehlgeschlagen) und Exit-Code im Laufprotokoll.
- Befehlskarten direkt im Chat (`TaskChatInlineChanges`), aber ohne Aussage, was dabei herauskam.
- Verbindungsaufrufe (MCP) nur in der Aktivitätsansicht, drei Klicks tief, als Zeile mit dem rohen Werkzeugnamen.
- Eine Werkzeug-Einordnung (`tool-taxonomy.ts`) mit Familie und Verbindungsname. Darauf baut die Mod auf.

## Abweichungen vom Plan

- Der Exit-Code wurde schon angezeigt, dafür kein eigener Chip.
- Zusätzlich zu den Chips: Verbindungsaufrufe, die etwas ändern oder scheitern, stehen jetzt als eigene Karte direkt im Chat (mit Fehlerzeile). Reine Leseaufrufe (get, list, search …) bleiben verborgen, außer sie scheitern. Ohne das wären die Verbindungs-Chips nur drei Klicks tief zu sehen gewesen.
- Die Testerkennung (vitest, jest, pytest, playwright, go) ist aus `tetrxs/paperclip-live` übernommen (`src/ui/model/tests.ts`), per `gh api` gelesen.
- Unbekannte Werkzeuge bekommen keinen Chip. Lieber nichts als etwas Falsches.

## Szenarien

1. Wie viele Klicks, bis man sieht, ob Tests grün waren, ob ein Aufruf geklappt hat und was eine Verbindung getan hat?
2. Stimmen die Chips mit dem Laufprotokoll überein?
3. Kostet das zusätzliche Anfragen?

## Ergebnis

| Kennzahl | Vorher (LAB-102, LAB-103) | Nachher (LAB-102, LAB-103) |
|---|---|---|
| Chips beim Laden | 0 / 0 | 0 / 0 |
| Chips nach 1 Klick | 0 / 0 | 7 / 7 |
| Chips nach 2 Klicks (Aktivitätsansicht) | 0 / 0 | 0 / 0 (die Ansicht ersetzt die Karten, Chips stehen dort in den Werkzeugzeilen) |
| Klicks bis Testergebnis | 2 bis 3 (Lauf aufklappen, Protokoll lesen) | 1 |
| Klicks bis Verbindungsergebnis | 3 | 1 |
| Falsche Chips | entfällt | 0 (`pnpm build` richtig ohne Chip) |
| API-Anfragen Aufgabenseite | 74 / 74 | 74 / 74 |
| Konsolenfehler | 1 (bekannter 404) | 1 (derselbe 404) |

Gezeigte Chips (nach 1 Klick): „212 passed“, „212 passed, 3 failed“, „HTTP 404“, „Notion · done“, „Gmail · failed“ und zweimal „HTTP 200“ (die API-Aufrufe des Laboragenten selbst).

Dass beim Laden 0 Chips zu sehen sind, liegt am Aufbau des Chats: abgeschlossene Läufe sind hinter „More run output“ eingeklappt. Das bleibt so; ein Klick ist der Weg zu jedem Detail eines Laufs.

Tokens und Kosten der Agenten: unverändert, die Mod zeigt nur an. Die Chips werden im Browser aus dem schon geladenen Protokoll berechnet.

## Tests

- UI: `tool-result-chip.test.ts` (6), `TaskChatToolResultChip.test.tsx` (4), `TaskChatToolCard.chip.test.tsx` (3). Alle zuerst rot, dann grün. Task-Chat gesamt 34 Dateien, 534 Tests grün.
- UI gesamt: 630 Dateien, 7571 grün, 1 übersprungen (K4: 7558). Typecheck aller Pakete grün.

## Screenshots

- `webscale/docs/screenshots/k5-nachher-hell.png`, `k5-nachher-dunkel.png`: Chat nach einem Klick, Chips an Befehls- und Verbindungskarten.
- `webscale/docs/screenshots/k5-nachher-dark-narrow.png`: schmal und dunkel.
- `webscale/docs/screenshots/k5-vorher-hell.png`: dieselbe Stelle vorher.

## Offene Schwächen

- `claude_local` liefert keinen `currentToolName`, laufende Aufrufe haben deshalb noch keinen Chip.
- Testerkennung nur für die fünf häufigsten Formate. Andere Läufe bekommen keinen Chip.
- Die Lesen-oder-Ändern-Entscheidung für Verbindungen hängt am Verb im Werkzeugnamen. Ungewöhnlich benannte Werkzeuge werden als ändernd gezeigt (lieber eine Karte zu viel als eine verschluckte Änderung).
- Mit echten Claude-Agenten noch nicht geprüft; geskriptete Ausgaben decken die Formate ab, nicht die Vielfalt echter Läufe.
