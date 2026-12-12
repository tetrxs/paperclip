# Messung G3: Weiterleitung enger gefasst (2026-12-12)

## Frage
Gehen nur noch Nachrichten an den Partner, die für ihn gemeint sind?

## Regel (Entscheidung E26)
- In der eigens angelegten Gesprächsaufgabe (auf der angefragten Seite) geht weiter alles, was der zuständige Agent und Menschen schreiben. Diese Aufgabe gibt es nur für das Gespräch, auch Zwischenstände sind dort für den Partner gedacht.
- In der eigenen Aufgabe des Fragenden geht ohne Erwähnung genau eine Antwort auf die letzte Nachricht des Partners. Statuszeilen, "finished" und Abschlussnotizen bleiben daheim. Mit Erwähnung geht immer alles.
- Was ein Mensch in seiner eigenen Aufgabe schreibt, geht nur mit Erwähnung des Kollegen. Sonst würde eine Anweisung an den eigenen Agenten beim Partner landen.
- Hinweise von Paperclip selbst (`system_notice`) und Kommentare ohne Autor gehen nie. Vorher gingen Kommentare ohne Autor als "A person on the other side writes" hinaus, das war ein Fehler.

## Ergebnis im Labor (B hinter Firewall, Szenario `frage`)

| Gesprächsaufgabe auf B | Vorher (LAB-20) | Nachher (LAB-22) |
|---|---|---|
| Frage | ja | ja |
| "finished" (Laufabschluss von Lena) | ja | nein |
| Pauls Antwort mit PDF | ja | ja |
| "Danke. Ich trage die Zahlung ein." | ja | ja (Antwort auf Pauls Nachricht) |

Zeiten unverändert: angekommen 2,8 s, Antwort bei A 5,3 s. Schleifenbremse greift weiter nach 6 Wechseln (7,6 s), weil jede Antwort auf die letzte Partnernachricht folgt.

## Tests
`server/src/__tests__/federation.test.ts`: "in its own task the asker's later comments stay home unless they answer or mention" und "never forwards Paperclip's own notices, not even in the conversation issue". 28 von 28 grün.

## Grenze
Schreibt der Fragende ohne Erwähnung erst "Moment" und dann die eigentliche Antwort, geht nur "Moment". Für eine zweite Nachricht muss er den Kollegen erwähnen.
