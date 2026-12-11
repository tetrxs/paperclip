# Messung M3 „Warum wartet das?“ (2026-12-11)

Branch: `feat/waiting-reason`. Labor wie bei K7, dazu zwei Skripte:
- `webscale/lab/waiting.mjs` legt je Ursache eine Aufgabe an und schreibt die bekannte Ursache (Ground Truth) nach `$LAB_HOME/results/waiting-<tag>.json`. Über die geskripteten Agenten laufen Freigabe, Frage an einen Menschen, offene Teilaufgabe, blockiert mit Grund und Absturz mit neuem Versuch. Über die API laufen „niemand zugewiesen“, „blockiert durch andere Aufgabe“ und „Agent pausiert“ (Paul wird angehalten und bleibt es).
- `webscale/lab/waitcheck.mjs` öffnet das Board im Browser, liest auf jeder Karte den Text ohne Titel und auf der Aufgabenseite die Hinweise über dem Chat und vergleicht beides mit der Ground Truth. Dabei zählt es auch die Anfragen pro Board und die Konsolenfehler.

Vorher: Oberfläche aus `f6f48f55e` (Stand vor M3), gleicher Server, gleiche Aufgaben.

## Was es vorher schon gab

Viele Einzelteile, aber kein gemeinsamer Satz: das Freigabe-Banner und die Marke aus K8, `TaskChatBlockerLinks` für Aufgaben, die durch andere blockiert sind, die Unterbrechungsanzeige („Agent resumes in 22s“) bei geplantem neuem Versuch, `blockedInboxAttention` nur in der Inbox. Auf der Board-Karte stand außer der Freigabe-Marke nichts.

## Abweichungen vom Plan

- Eigene Leseroute `GET /companies/:id/issues/waiting-reasons?ids=` statt eines Felds in der Route `issues/outcomes` aus K4. Grund: die Ergebnis-Bilanz lässt Aufgaben ohne Ergebnis weg, und wartende Aufgaben haben meist noch keins. Kosten: eine Anfrage mehr pro Board (45 auf 46). Rechte wie bei `outcomes`. Freigaben gehen nur mit Lesebedingung in die Antwort, und für Agenten bleiben sie draußen.
- Kein Feld in `GET /issues/:id`: die Aufgabenseite nutzt dieselbe Route mit einer Id.
- Der Hinweis oben im Chat blendet Gründe aus, die Paperclip dort schon zeigt: Freigabe (Banner), blockiert durch Aufgabe (Blocker-Links) sowie Absturz und Budget (Unterbrechung). Nichts erscheint doppelt.
- Neu gegenüber dem Plan ist der Fall „letzter Lauf gescheitert“ (`run_failed`). Die erste Nachmessung zeigte ihn: zwischen zwei Wiederholungsrunden ist kein neuer Versuch geplant, die Aufgabe hängt und braucht einen Menschen. Ohne diesen Fall blieb die Karte stumm (7/8 statt 8/8).
- „Aufgabenbaum angehalten“ und „Agent beschäftigt“ laufen in `queued` zusammen („Queued for Mia“).
- Testgetrieben mit zwei Ausnahmen: der Datenbanktest für `listWaitingReasons` und der Komponententest für den Hinweis im Chat entstanden direkt nach dem Code und liefen nie rot. Alle anderen Tests (Auflöser, Route, UI-Text, Karte, Live-Neuladen, `run_failed`) waren erst rot, dann grün.

## Szenarien und Zahlen

8 Ursachen je Durchgang. Ground Truth `waiting-9t5ud` (LAB-139 bis LAB-146) und `waiting-aafyk` (LAB-148 bis LAB-155).

| | Vorher (2 Läufe) | Nachher (8 Läufe, 2 Datensätze) |
|---|---|---|
| Grund auf der Board-Karte richtig benannt | 1 von 8 (nur Freigabe) | 8 von 8 in allen Läufen mit `run_failed` (erster Stand ohne `run_failed`: 8/8 und 7/8) |
| Grund oben in der Aufgabe richtig benannt | 2 und 3 von 8 | 8 von 8 hell und dunkel, Desktop und schmal (siehe Ausreißer) |
| Klicks, bis man den Grund sieht | mindestens 1 (Aufgabe öffnen), bei 5 von 8 auch dann nicht | 0, er steht auf der Karte |
| Anfragen pro Board | 45 | 46 |
| Konsolenfehler | 1 bekannter 404 | derselbe 404, kein neuer |
| Läufe, Tokens, Kosten | keine Änderung, M3 liest nur | |

Ausreißer: zwei Läufe in der schmalen Ansicht meldeten oben 7 von 8. Betroffen war die Absturz-Aufgabe, während Paperclip gerade „Agent resumes in 22s“ zeigte. Den Grund sah man also, nur kannte das Prüfskript die Formulierung nicht. Ich habe das Muster erweitert („resumes in“, „trying again“). Drei weitere Läufe schmal kamen auf 8/8. Ein Fehler der Oberfläche war das nicht.

Nicht im Labor abgedeckt: Budget erschöpft und Monitor-Termin. Beide prüfen nur Unit-Tests, ein Szenario fehlt noch.

## Bilder

- Vorher: `screenshots/m3-vorher-board-light-desktop.png`, `screenshots/m3-vorher-aufgabe-blocked-light-desktop.png`
- Nachher Board: `screenshots/m3-nachher-board-{light,dark}-{desktop,narrow}.png`
- Nachher Aufgabe: `screenshots/m3-nachher-aufgabe-blocked-light-desktop.png`, `screenshots/m3-nachher-aufgabe-subtask-dark-desktop.png`, `screenshots/m3-nachher-aufgabe-paused-light-narrow.png`

## Tests

- Server: Auflöser 9/9, Datenbank 2/2, Route 2/2, OpenAPI 59/59. `typecheck-layers` grün (Exit 0).
- UI: `waiting-reason` 4/4, `KanbanBoard.live` 11/11, `LiveUpdatesProvider` 142/142, Hinweis 2/2, `tsc` sauber. Ganze UI-Suite: 635 Dateien, 7595 bestanden, 1 übersprungen. Server gezielt (Issues-Routen, Ergebnis-Bilanz, OpenAPI, M3): 11 Dateien, 150 Tests grün.

## Bewertung

Die Frage „warum passiert da nichts?“ beantwortet jetzt die Karte selbst, in einem kurzen Satz mit Symbol: Person (du oder ein Agent muss handeln), Aufgabe (eine andere Aufgabe hält auf) oder Uhr (es geht von selbst weiter). Die Farbe kommt aus dem Token der Freigabe-Marke, hell und dunkel lesbar. Auf der Aufgabenseite steht derselbe Satz, ohne etwas zu wiederholen, was Paperclip schon zeigt.

## Offene Schwächen

- Budget und Monitor ohne Laborszenario.
- `run_failed` sagt nicht, warum der Lauf scheiterte. Der Fehlertext steht im Chat, aber nicht auf der Karte.
- Der Satz ist englisch wie die übrige Oberfläche. Eine Übersetzung kommt mit der allgemeinen Sprachfrage.
- Paul bleibt im Labor pausiert. Wer ihn braucht: `POST /api/agents/<id>/resume`.
