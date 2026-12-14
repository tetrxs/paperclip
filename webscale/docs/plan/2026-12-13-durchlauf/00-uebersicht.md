# Plan: Aufträge laufen durch

Quelle: Auftrag von Vincent vom 2026-12-13, Befund `webscale/docs/messungen/2026-12-13-stillstand-befund.md`. Grundlage: Stand `webscale/2026.1207` (Merge `0ae90def9`).

## Ziel

Jede offene Aufgabe hat jederzeit genau einen nächsten Handelnden, den Paperclip kennt und erreicht. Fehlt er, erkennt und behebt Paperclip das im selben Moment, in dem es entsteht: beim Statuswechsel, beim Laufende, beim Beantworten einer Karte, beim Pausieren eines Agenten. Keine Zeitschaltuhren, keine Wächter mit Frist.

## Grundsätze

- Nativ im Quellcode, als Kernfunktion. Ereignisgetriebene Teile nutzen `subscribeCoreDomainEvents` (Muster `server/src/modules/mention-wake/`), keine Plugins.
- Allgemein für jede Instanz und jede Art von Agentenarbeit. Keine Firmennamen, keine IDs im Code. Einstellungen als Firmeneinstellung mit allgemeiner Voreinstellung.
- Vorhandenes zuerst: `issue_disposition_repair`, `routable-blocked.ts`, `waiting-reason.ts` (M3), `board-notify`, Prüfstufen aus `issue-execution-policy.ts`.
- Ein Branch pro Schritt von `webscale/2026.1207`, testgetrieben, kleine Conventional Commits auf Englisch, Pull Request zurück auf `webscale/2026.1207`.
- Jeder Schritt wird vorher und nachher mit dem Laborszenario `durchlauf` gemessen. Ohne Verbesserung wird nicht gemergt.
- Eintrag in `webscale/CHANGES.md`, Kandidaten für Paperclip markiert. Übergabe nach jedem Schritt in `webscale/docs/handoffs/`.
- Nichts auf dem echten Server. Das kommt erst nach Vincents Go über `webscale/ops/`.

## Reihenfolge

| Schritt | Datei | Warum hier |
|---|---|---|
| 12a | `12-abnahme-labor.md` | Ausgangsmessung: ohne Zahl vorher kein Vergleich |
| 01 | `01-erwaehnung-nie-verwerfen.md` | Häufigster Einzelfehler (WEB-90), unabhängig vom Rest |
| 02 | `02-blocked-nur-mit-anderem.md` | Schließt Selbstblockaden; Voraussetzung für 04 |
| 03 | `03-fragekarte-mit-adressat.md` | Schließt WEB-69/70; Voraussetzung für 04 |
| 04 | `04-zustaendigkeit-am-laufende.md` | Kern: `resolveNextActor` und Reparatur am Laufende |
| 05 | `05-ketten-sofort-pruefen.md` | Wendet 04 auf wartende Aufgaben in Ketten an |
| 06 | `06-eingang-des-menschen.md` | Menschen als gültige Handelnde erst nach Zustellung |
| 11 | `11-regeln-in-den-quellcode.md` | Agenten kennen die neuen Regeln; NODE_ENV |
| 07 | `07-pruefung-ohne-neuzuweisung.md` | Abbrüche durch Neuzuweisung, Standard-Prüfer |
| 08 | `08-lange-jobs-als-ereignis.md` | Zeitüberschreitungen und Monitor-Timer |
| 09 | `09-stoerung-statt-blockade.md` | Ausfälle von Verbindungen blockieren nicht |
| 10 | `10-abhaengigkeiten-und-backlog.md` | Backlog rückt nach, Textverweise werden Struktur |
| 12b | `12-abnahme-labor.md` | Endmessung, Ziel Totzeit 0, Eingriffe 0 |

Schritt 11 kommt vor 07, weil 02 und 03 neue 422-Antworten einführen, die Agenten erst mit den Anleitungen im Skill sauber bedienen.

## Abhängigkeiten zwischen den Schritten

- 04 braucht 02 und 03: Nur wenn `blocked` und Fragekarten immer einen anderen Handelnden nennen, kann `resolveNextActor` sie als gültig zählen.
- 05 und 06 bauen auf `resolveNextActor` aus 04 auf.
- 08 und 09 ergänzen `resolveNextActor` um neue gültige Handelnde (Hintergrundjob, zurückgestellt mit Verbindung).
- Die Branches stapeln deshalb: jeder Schritt zweigt von `webscale/2026.1207` ab, nachdem der vorige gemergt ist. Solange ein Merge aussteht, zweigt er vom vorigen Schritt ab und der Pull Request nennt das.

## Messgröße

Totzeit: Minuten, in denen eine offene Aufgabe weder einen Lauf (laufend oder eingereiht) noch einen zugestellten Adressaten hat. Dazu Eingriffe von außen, verlorene Erwähnungen, Selbstblockaden, Abbrüche durch Neuzuweisung. Ziel: Totzeit 0, Eingriffe 0. Details in `12-abnahme-labor.md`.
