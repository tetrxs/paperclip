# Plan: kleine Mods K1 bis K8

Quelle: `docs/ideen.md`, Freigabe Vincent 2026-12-11 ("aus den kleinen alles"). Gilt für Paperclip 2026.1207.0.

## Grundsätze
- Allgemein für jede Agentenarbeit, nicht nur Code. Jede Anzeige braucht einen sinnvollen Fall ohne Dateien und ohne Tests.
- Erst prüfen, was Paperclip schon kann. Vorhandenes einschalten oder sichtbar machen statt neu bauen.
- Alles direkt im Fork `tetrxs/paperclip`: ein Feature-Branch pro Mod von `webscale/2026.1207`, kleine Commits, PR zurück nach `webscale/2026.1207`. Paperclips `AGENTS.md` und `DESIGN.md` gelten, dazu `webscale/README.md`.
- Testgetrieben, Abnahme im Labor mit Screenshots hell und dunkel, dann ein gemeinsames Einspielen.

## Reihenfolge
| Schritt | Datei | Warum zuerst |
|---|---|---|
| 1 | `01-wartungsmodus.md` | **Erledigt** (Commit `ed2647cca`). Macht das Einspielen ohne abgebrochene Läufe möglich |
| 2 | `02-agentenfarben.md` | Grundlage für Live-Status und Leitstand |
| 3 | `03-live-status-karten.md` | |
| 4 | `04-kosten.md` | Liefert Zahlen für die Bilanz |
| 5 | `05-ergebnis-bilanz.md` | |
| 6 | `06-ergebnis-chips.md` | |
| 7 | `07-freigaben-sichtbar.md` | |
| 8 | `08-benachrichtigungen.md` | Braucht eventuell deinen Discord-Bot-Token (gibst du selbst ein) |

## Abschluss
Einspielen mit `webscale/ops/` (build, deploy, rollback) während des Wartungsmodus. Danach Übergabedatei in `docs/handoffs/`.
