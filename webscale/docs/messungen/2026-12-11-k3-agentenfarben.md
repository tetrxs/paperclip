# Messung K3 Agentenfarben (2026-12-11)

Branch: `feat/agent-accent-colors`. Labor: `webscale/lab/lab.sh up`, Board mit `webscale/lab/board.mjs --hold 300` (8 feste Aufgaben, 3 davon mit laufendem Lauf), Screenshots mit `webscale/lab/shoot.mjs`.

## Was es vorher schon gab

Paperclip hat bereits ein Erscheinungsbild pro Agent: 17 Paletten in `packages/shared/src/agent-appearance.ts`, gespeichert in `appearance.paletteId`, bei Einstellung zufällig vergeben, für alte Agenten aus der ID abgeleitet. `AgentAvatar` zeichnet daraus das Bild. Der Plan (eigene Palette, `agentColor`) wurde deshalb angepasst: keine zweite Palette, sondern pro vorhandener Palette ein Text-Farbton (`--agent-accent-<palette>`) in Hell und Dunkel, der lesbar ist. Die Rohfarben der Paletten sind Verläufe für Flächen und als Schriftfarbe ungeeignet (siehe Kontrast unten).

## Szenarien

1. Board `/LAB/issues` mit fünf Agenten, drei davon gerade am Arbeiten.
2. Aufgaben-Chat `/LAB/issues/LAB-1` mit laufender Agentenzeile.
3. Jeweils hell und dunkel, Desktop 1440x900 und schmal 390x844.

## Ergebnis

| Kennzahl | Vorher | Nachher |
|---|---|---|
| Stellen mit Agentenfarbe außer Avatar | 0 | 2 (Name im Chat, linke Kante der Board-Karte) |
| Kontrast Rohpalette als Schrift auf Weiß, Minimum | 1,13:1 (16 von 18 unter 4,5) | entfällt |
| Kontrast Akzent-Token auf Weiß, Minimum | entfällt | 4,54:1 (alle 17 ab 4,5) |
| Kontrast Akzent-Token auf #171717, Minimum | entfällt | 5,23:1 (alle 17 ab 4,5) |
| API-Anfragen beim Laden Board | 89 bis 93 | 89 bis 93 |
| API-Anfragen beim Laden Chat | 155 bis 164 | 155 bis 164 |
| Konsolenfehler Board | 0 | 0 |
| Konsolenfehler Chat | 1 (404 einer Ressource) | 1 (derselbe 404) |
| UI-Tests im betroffenen Bereich | 511 grün | 524 grün (13 neue) |

Tokens und Kosten: die Mod ändert nur die Oberfläche, Läufe und Kosten sind unverändert (keine Agentenläufe betroffen).

## Screenshots

- Board hell: `../screenshots/k3-vorher-board-light-desktop.png`, `../screenshots/k3-nachher-board-light-desktop.png`
- Board dunkel: `../screenshots/k3-vorher-board-dark-desktop.png`, `../screenshots/k3-nachher-board-dark-desktop.png`
- Board schmal dunkel: `../screenshots/k3-vorher-board-dark-narrow.png`, `../screenshots/k3-nachher-board-dark-narrow.png`
- Chat hell: `../screenshots/k3-vorher-chat-light-desktop.png`, `../screenshots/k3-nachher-chat-light-desktop.png`
- Chat-Kopf dunkel, Ausschnitt: `../screenshots/k3-vorher-chat-kopf-dunkel.png`, `../screenshots/k3-nachher-chat-kopf-dunkel.png`

## Bewertung

Auf dem Board ist auf einen Blick zu sehen, welche Karte zu wem gehört, ohne den kleinen Avatar lesen zu müssen. Im Chat ist der Name in der Farbe des Avatars, das ordnet längere Verläufe mit mehreren Agenten. Kein Mehraufwand beim Laden, keine neuen Fehler.

## Offene Schwächen

- Paletten werden bei Einstellung zufällig vergeben. Zwei Agenten können ähnliche oder gleiche Farben bekommen (im Labor Mia und Lena ähnlich warm). Eine Vergabe, die bereits vergebene Paletten in der Firma meidet, wäre ein kleiner Folgeschritt.
- Der 404 im Chat besteht schon vorher und wurde nicht untersucht.
- Die schon vorher fehlende Live-Anzeige auf Board-Karten (siehe K2) ist auf den Vorher-Bildern zu sehen: Karten in Arbeit zeigen keinen Punkt, obwohl Läufe laufen.
