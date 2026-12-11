# Messung K2 Live-Status auf Karten (2026-12-11)

Branch: `feat/live-status-cards`. Labor: `webscale/lab/lab.sh up`, je Durchlauf `webscale/lab/board.mjs --hold 90` (drei Aufgaben mit laufendem Lauf: Mia schreibt eine Datei nach einem Notion-Aufruf, Emil führt `pnpm test auth` aus, Sara sucht in Gmail), nach 15 Sekunden `webscale/lab/livecheck.mjs --watch 30 --until-idle 150`. Je drei Durchläufe vorher (Stand `webscale/2026.1207` nach K3) und nachher.

## Was es vorher schon gab

- Die Board-Karte hatte bereits einen blauen Live-Punkt, und die Aufgabenseite berechnete die laufenden Aufgaben (`collectLiveIssueIds`). Sie gab sie aber nie an das Board weiter. Folge: Auf dem Board unter Tasks war nie ein Live-Punkt zu sehen. Das ist ein Fehler in Paperclip (eigener Commit, siehe `webscale/CHANGES.md`, Kandidaten für Paperclip).
- Der Server führt pro Lauf ein Statusfeld (`currentToolName`, `currentStatusMessage`). Für Claude-Läufe steht dort nur „Receiving agent output“, weil der Adapter seine Werkzeugaufrufe nur ins Laufprotokoll schreibt. Deshalb liest die Karte den Schritt aus dem Protokoll, mit den Parsern der Adapter, die auch der Task-Chat nutzt. Das funktioniert für jeden Adaptertyp gleich.
- Für den Text gibt es schon ein anbieterneutrales Vokabular (`tool-taxonomy.ts`). Die Karte nutzt es, damit Chat und Board dieselben Worte verwenden.

## Szenarien

1. Board unter Tasks, drei Agenten arbeiten gleichzeitig. Wie viele laufende Aufgaben sind auf dem Board als laufend erkennbar? Steht dort, was gerade passiert?
2. Wie viele Klicks braucht ein Mensch, um zu sehen, woran ein Agent gerade arbeitet?
3. Wie lange nach dem Laden steht der erste Schritt da? Verschwindet alles nach Laufende?
4. Wie viele Anfragen kostet das (beim Laden, während 30 Sekunden Beobachtung)?

## Ergebnis

| Kennzahl | Vorher (3 Durchläufe) | Nachher (3 Durchläufe) |
|---|---|---|
| Laufende Läufe laut Server | 3 / 6 / 6 | 3 / 3 / 3 |
| Karten mit Live-Punkt | 0 / 0 / 0 | 3 / 3 / 3 |
| Karten mit aktuellem Schritt | 0 / 0 / 0 | 3 / 3 / 3 |
| Klicks bis „was macht Emil gerade“ | 1 (Aufgabe öffnen, im Chat lesen) | 0 |
| Erster Schritt sichtbar nach Laden | nie | 5,9 s / 4,8 s / 6,4 s |
| Punkt und Schritt weg nach Laufende | entfällt | ja, in 3 von 3 Durchläufen (spätestens 43 s nach Ende der Beobachtung, die Läufe enden dort nach etwa 35 s) |
| API-Anfragen in den ersten 10 s | 40 / 40 / 35 | 44 / 42 / 42 |
| API-Anfragen während 30 s Beobachtung | 0 / 19 / 19 | 0 / 0 / 0 |
| Konsolenfehler | 0 | 0 |
| UI-Tests gesamt | 7526 grün | 7536 grün (10 neue: 8 Ableitung und Zuordnung, 2 Board) |

Erklärungen:
- Vorher liefen in Durchlauf 2 und 3 noch die Läufe des vorigen Durchlaufs, daher 6.
- Die zusätzlichen 2 bis 4 Anfragen beim Laden sind je eine Protokoll-Leseanfrage pro laufendem Lauf (höchstens die letzten 16 kB). Danach kommt alles über die bestehende Live-Verbindung, nicht pro Karte und nicht im Takt.
- Die 19 Anfragen vorher während der Beobachtung sind Neuladungen, die durch fertig werdende Läufe des vorigen Durchlaufs ausgelöst wurden, kein Unterschied der Mod.
- Tokens und Kosten: unverändert, die Mod ändert nur die Oberfläche.

Gelesene Schritte (Nachher, Durchlauf 1):
- Tests für Login reparieren: „Running a command · pnpm test auth“
- Instagram-Post zur Messe: „Writing a file · posts/messe.md“
- Rechnungen Dezember verschicken: „Gmail: Searching · q: rechnung dezember“

## Screenshots

- Spalte In Progress hell, vorher: `../screenshots/k2-vorher-spalte-hell.png` (laufende Karten ohne Punkt)
- Spalte In Progress hell und dunkel, nachher: `../screenshots/k2-nachher-spalte-hell.png`, `../screenshots/k2-nachher-spalte-dunkel.png`
- Board hell Desktop, nachher: `../screenshots/k2-nachher-board-light-desktop.png`
- Board dunkel schmal, nachher: `../screenshots/k2-nachher-board-dark-narrow.png`

## Bewertung

Das Board zeigt jetzt, wer gerade woran arbeitet und mit welchem Schritt, ohne eine Aufgabe zu öffnen. Die Formulierung ist allgemein (Befehl, Datei, Connector mit Namen, sonst letzter Zwischentext) und gilt für jede Art von Agentenarbeit. Der Punkt pulsiert nur ohne „Bewegung reduzieren“.

## Offene Schwächen

- Bei Werkzeugen ohne bekanntes Zielfeld steht die Eingabe als `schlüssel: wert` da (Gmail: `q: rechnung dezember`). Lesbar, aber nicht schön.
- Schmal liegt die Spalte In Progress rechts außerhalb des Bildes, das Board scrollt seitlich. Das war vorher schon so; eine Ansicht „laufend zuerst“ für schmale Bildschirme wäre ein eigener Schritt (passt zu M1 Leitstand).
- Läuft ein langer Schritt schon vor dem Laden der Seite, erscheint er erst, wenn er im gelesenen Protokollende liegt; bei sehr langer Ausgabe (über 16 kB seit dem letzten Werkzeugaufruf) steht dort der Zwischentext statt des Befehls.
- Die anderen Board-Ansichten (Projekt-Aufgaben über `IssuesList`) zeigen den Schritt noch nicht, nur den Punkt.
- Mia und Emil haben ähnliche Farben (zufällige Palette, siehe K3).
