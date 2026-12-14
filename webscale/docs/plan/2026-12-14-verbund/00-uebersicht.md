# Plan: Verbund über zwei abgeschottete Server

Quelle: Wunsch von Vincent vom 2026-12-14, Befund `webscale/docs/messungen/2026-12-14-verbund-befund.md`. Grundlage: `webscale/2026.1207` (066c6ac8b).

## Ziel

Zwei Paperclips arbeiten im Team zusammen, egal wo sie stehen und wie sie abgeschottet sind. Die Einrichtung ist ein Code, den eine Seite der anderen gibt. Man sieht jederzeit, ob die Verbindung trägt. Menschen und Agenten erreichen die Agenten des Partners im Chat und in Aufgaben.

## Grundsätze

- Allgemein für jede Instanz, keine Firmennamen oder Adressen im Code.
- Was zwischen den Servern geht, bleibt signiert je Kopplung (vorhanden); ein Vermittler kann nichts fälschen.
- Kein Dienst eines Dritten als Pflicht. Ein Vermittler ist Paperclip-Code, den jeder selbst betreiben kann.
- Ein Branch pro Schritt von `webscale/2026.1207`, testgetrieben, Messung im Labor vorher und nachher, Pull Request zurück.

## Reihenfolge

| Schritt | Datei | Warum hier |
|---|---|---|
| V1 | `V1-chat-mit-partner.md` | Der Fehler, den Vincent gesehen hat; unabhängig vom Netz |
| V2 | `V2-vermittler.md` | Der einzige Weg, wenn beide Seiten abgeschottet sind |
| V3 | `V3-einfache-einrichtung.md` | Ein Code, Weg wird selbst gewählt, Zustand sichtbar |
| V4 | `V4-abnahme-labor.md` | Alle Netzlagen mal alle Szenarien, zweimal gemessen |
