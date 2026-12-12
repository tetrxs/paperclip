# Messung: Standard-Avatar statt Schleim-Figur (2026-12-12)

## Frage
Vincent: Die Schleim-Figur soll komplett raus. Jeder Agent bekommt einen einheitlichen Standard-Avatar, damit es nicht so unregelmäßig aussieht.

## Entscheidungen (selbst getroffen, Bauchgefühl)
- Standard ist der Stil People (Avataaars) mit freundlichem Gesicht (Augen "default", Mund "smile", Brauen "defaultNatural"). Frisur, Kleidung und Hautton kommen aus dem Seed, damit sich Agenten unterscheiden, aber alle zum selben Stil gehören.
- Bestehende Agenten ohne eigenen Avatar: der Standard wird beim Anzeigen berechnet, Seed ist die Agenten-ID. Keine Migration, nichts in der Datenbank wird umgeschrieben. Zurückdrehen heißt: Code zurück.
- Neue Agenten: bekommen beim Anlegen einen Standard-Avatar mit zufälligem Seed, der gespeichert wird.
- Die erste Änderung an einem bestehenden Agenten (Name, Titel, Rücksetzen einer Revision) speichert den angezeigten Standard mit. Das sieht genauso aus wie vorher angezeigt, also ändert sich für niemanden etwas Sichtbares.
- Ein hochgeladenes Bild und ein selbst gebauter Avatar haben Vorrang, wie bisher.
- Im Baukasten heißt der Knopf "Classic" jetzt "Default" und führt zum Standard-Avatar zurück.
- Das Slack-App-Symbol (PNG) wird aus dem gebauten Avatar gezeichnet (sharp, schon im Server). Vorher fiel es bei einem hochgeladenen Bild auf die Schleim-Figur zurück, das hat ein Test gezeigt.
- Der WebGL-Code der Figur bleibt im Repo (Paperclip-Upstream), wird aber nicht mehr erreicht: jeder Agent hat jetzt einen gebauten Avatar oder ein Bild.

## Aufbau
Labor A (Labor GmbH, 10 Agenten) und Labor B (Agentur Berg, 9 Agenten). "Vorher" über die API des noch alten Servers, "Nachher" nach Neustart mit neuem Code. Screenshots mit `webscale/lab/verbund/stdshot.mjs nachher` (hell, dunkel, breit, schmal; Agentenliste, Organigramm, Agentenseite, Dashboard).

## Ergebnis

| | Vorher | Nachher |
|---|---|---|
| Labor A: Agenten mit Schleim-Figur | 5 von 10 | 0 von 10 |
| Labor B: Agenten mit Schleim-Figur | 5 von 9 | 0 von 9 |
| Neuer Agent per API | Schleim-Figur in zufälliger Farbe | Standard-Avatar, gespeichert (SVG 4,8 KB) |
| WebGL-Canvas auf Agentenliste, Organigramm, Agentenseite | lief für Figuren ohne gebauten Avatar | 0 |
| Konsolenfehler (16 Screenshots) | | 0 |
| Slack-App-Symbol bei hochgeladenem Bild | Schleim-Figur | Standard-Avatar als PNG |

## Tests
- shared: 1455/1455.
- Server: Avatar, Profilbild, Slack-Einrichtung, Persona, Revisionen, Verbund und Portabilität: 147 und 171 Tests grün. Fünf alte Erwartungen auf die Schleim-Figur angepasst.
- UI: 6781 grün. Rot ist nur `clipboard-usage.test.ts`, das schon auf dem Arbeitszweig ohne diese Änderung rot ist.
- Typecheck Server (Schichten) und UI grün, Modulgrenzen grün.

## Offen
- Im Labor gibt es jetzt einen Testagenten "Neu9073" (Labor A), angelegt für die Messung.
- Die Farbpalette eines Agenten färbt weiter nur Namen und Akzente, nicht die Kleidung des Standard-Avatars. Wäre eine kleine Folgeidee.
