# Messung M1 Leitstand (2026-12-11)

Branch: `feat/control-room`. Labor wie bei M3. Neues Prüfskript `webscale/lab/controlroomcheck.mjs`:
- Es holt die Wahrheit aus der API: Agentenstatus, laufende Läufe mit Aufgabe, Kosten heute pro Agent und offene Freigaben pro anfragendem Agenten.
- `--mode before` geht die Seiten durch, die es heute dafür gibt (Agents, Live runs, Costs, Approvals), und hält fest, welche Seite welche Tatsache pro Agent zeigt.
- `--mode after` öffnet den Leitstand und vergleicht jede Kachel mit der API.
- `--watch N` zählt die Anfragen pro Minute und hält jeden Ampelwechsel mit Zeitstempel fest.
- `--fullscreen` drückt auf „Full screen“ und prüft, dass nur der Leitstand im Vollbild steht.

Szenario: `board.mjs --hold 900`. Mia, Emil und Sara arbeiten 15 Minuten, Paul ist pausiert (aus M3), Lena wartet auf eine Teilaufgabe, und für Mia sind 3 Freigaben offen. Danach kam `board.mjs --hold 40` für die Ampelwechsel.

## Was es vorher schon gab

Alle Angaben gab es, aber verteilt auf vier Seiten. Den Status zeigt Agents, die Aufgabe Live runs, die Kosten Costs und die Freigaben Approvals. Eine Kachel pro Agent und ein Vollbild gab es nicht.

## Abweichungen vom Plan

- Keine neue Server-Route. Der Leitstand lädt sechs vorhandene Abfragen: Agenten, Live-Läufe, Kosten pro Agent ab heute 0 Uhr, offene Freigaben, offene Aufgaben der Agenten (kompakte Liste, höchstens 200) und Wartegründe aus M3. Beim Laden sind das 105 Anfragen statt 429 für die vier alten Seiten zusammen, deshalb ist eine Sammelroute nicht nötig.
- Den Live-Schritt holt der Leitstand über `useBoardLiveSteps` pro Aufgabe des laufenden Laufs. Eine Variante nach Agent war unnötig.
- Die Ampel kennt einen Fall mehr als geplant: „Fehler“ auch dann, wenn eine offene Aufgabe des Agenten den M3-Grund „letzter Lauf gescheitert“ trägt. So bleibt sichtbar, dass dort ein Mensch gebraucht wird, auch wenn der Agent gerade nichts tut.
- Reihenfolge der Kacheln wie in der Agentenliste, damit auf dem zweiten Monitor nichts springt.
- Eintrag unter „More“ in der neuen Seitenleiste und als Zeile unter „Dashboard“ in der klassischen Seitenleiste, die kein „More“ hat.
- Testgetrieben: Logik (7 Tests) und Kachel (1 Test) waren erst rot, dann grün. Die Seite selbst hat keinen eigenen Komponententest, denn sie verbindet nur Abfragen. Das prüft der Ende-zu-Ende-Lauf im Labor.

## Szenarien und Zahlen

| | Vorher | Nachher |
|---|---|---|
| Seiten, bis man für alle 5 Agenten Status, Aufgabe, Kosten heute und Freigaben kennt | 4 (Agents, Live runs, Costs, Approvals), mindestens 4 Klicks | 1, ein Klick über „More“ |
| Gefundene Tatsachen | 14 von 14, verteilt auf 4 Seiten | 25 von 25 Prüfungen je Kachel (Kachel, Ampel, Aufgabe, Kosten, Freigaben), in 4 Läufen: hell und dunkel, Desktop und schmal |
| Anfragen beim Laden | 429 (4 Seiten zusammen) | 105 |
| Anfragen pro Minute bei offener Seite | nicht gemessen | 24 und 13 (zwei Beobachtungen mit 150 s und 480 s) |
| Zeit von Laufende bis Ampelwechsel | kein Leitstand | 0,26 s (Sara), 0,41 s (Emil), 0,11 s (Emils Folgelauf scheitert). Das Skript fragt alle 0,5 s ab, genauer kann die Messung nicht sein. |
| Vollbild zeigt nur den Leitstand | nicht vorhanden | ja, in allen 4 Läufen |
| Konsolenfehler | keine | keine beim Laden. Bei 480 s Beobachtung zweimal der bekannte 404 aus K2. |
| Läufe, Tokens, Kosten | keine Änderung, der Leitstand liest nur | |

Beobachtung beim Ampelwechsel: Emil sprang nach seinem erfolgreichen Lauf nicht auf „frei“, sondern auf „Fehler“. Das ist richtig, denn ältere Aufgaben von Emil (Export, LAB-134 und LAB-143) warten mit „letzter Lauf gescheitert“ auf einen Menschen. Der nächste Lauf scheiterte wieder (Szenario `absturz`), auch das zeigt die Kachel.

Zur Vorher-Messung: Das Skript sucht die Tatsachen im Text rund um den Agentennamen. Bei den Freigaben prüft es nur, ob der Agent auf der Freigabeseite steht, nicht die Zahl. Der Vergleich der Kosten ist nur deshalb gültig, weil das Labor heute angelegt wurde. Die Seite Costs zeigt nicht „heute“, sondern den eingestellten Zeitraum.

## Bilder

- Vorher: `screenshots/m1-vorher-{agents,live,costs,approvals}-light-desktop.png`
- Nachher: `screenshots/m1-nachher-{light,dark}-{desktop,narrow,fullscreen}.png`

## Tests

- UI: `control-room` 7/7, `ControlRoomTile` 1/1, `tsc` sauber. Ganze UI-Suite: 637 Dateien, 7603 bestanden, 1 übersprungen. Am Server hat sich nichts geändert.

## Bewertung

Ein Blick reicht jetzt. Jede Kachel nennt Name und Rolle in der Farbe des Agenten, die Ampel als Chip mit Wort (nicht nur Farbe), die Aufgabe als Link, den aktuellen Schritt oder den Wartegrund aus M3, die Kosten heute und offene Freigaben. Im Vollbild wachsen Schrift und Kacheln für den Blick aus zwei Metern. Die Farben kommen aus den vorhandenen Status-Tokens, hell und dunkel.

## Offene Schwächen

- Die Freigaben zählen nach anfragendem Agenten. Eine Freigabe, die ein Mensch angelegt hat, erscheint auf keiner Kachel, nur in der Seitenleiste.
- Mehr als 200 offene Aufgaben: dann fehlen Wartegründe für die ältesten. Für heutige Firmen reicht das.
- „Frei“ zeigt die nächste Aufgabe nur, wenn sie dem Agenten zugewiesen ist.
- Der Leitstand ist englisch wie die übrige Oberfläche.
