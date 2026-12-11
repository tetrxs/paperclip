# Messung G1 Stufe B: Pausieren friert ein (2026-12-11)

Branch: `feat/freeze-pause`. Konzept: `webscale/docs/konzepte/g1-einfrieren.md`, Stufe B. Vincents Vorgabe: "Pausieren soll einfrieren".

## Szenario

`webscale/lab/freezecheck.mjs`: eine Aufgabe mit sechs Werkzeugschritten zu je 3 s. Sobald Schritt 3 begonnen hat, pausiert das Skript den Agenten, wartet 10 s und setzt ihn fort. Mit `--restart` startet es das Labor in der Pause neu. Der geskriptete Agent (`fake-claude.mjs`) schreibt jeden Schritt mit Sitzung in `fake-steps.jsonl`. Wird eine Sitzung mit `--resume` fortgesetzt, überspringt er Schritte, die in ihr schon fertig waren, wie die echte CLI.

Gemessen: Ist die Aufgabe am Ende erledigt? Wie viele Sitzungen gab es? Welche Schritte liefen doppelt? Wie lange dauert es vom Fortsetzen bis fertig? Springt die Aufgabe zwischendurch auf "blockiert"?

## Was es vorher gab

Pause brach den laufenden Lauf ab. Etwa 0,2 s später setzte die Wiederherstellung die Aufgabe auf "blockiert" (`recovery.reconcile_stranded_assigned_issue`), legte eine Board-Eskalation an und wollte eine Benachrichtigung schicken. Nach dem Fortsetzen ging es nicht weiter.

## Was neu ist

1. `server/src/services/agent-freeze.ts`. Beim Pausieren werden laufende Läufe mit `agent_paused` gestoppt und als `frozen` markiert. Beim Fortsetzen weckt Paperclip für jeden eingefrorenen Lauf seit der letzten Fortsetzung die Aufgabe genau einmal, mit einem Satz für den Agenten: weitermachen, nichts wiederholen. Die Marken liegen am Lauf in der Datenbank, ein Neustart in der Pause verliert nichts. Die Routen `pause` und `resume` in `server/src/routes/agents.ts` vermerken die Läufe und Aufgaben im Aktivitätslog.
2. Fix in `server/src/services/heartbeat/run-completion.ts`. Gewinnt der Stopp gegen das Ende des Adapters, verwarf Paperclip das ganze Ergebnis, auch die Sitzung. Jetzt bleibt die Sitzung eines gestoppten Laufs erhalten (`session_id_after`, Task-Sitzung), damit der nächste Lauf sie fortsetzt.
3. Fix im Claude-Adapter (`packages/adapters/claude-local/src/server/execute.ts`). Ein mitten im Lauf beendeter Prozess schreibt keine Ergebniszeile. Der Adapter gab dann keine Sitzung zurück, obwohl die Startzeile sie schon nannte. Jetzt gibt er sie zurück.
4. Fix in der Wiederherstellung (`server/src/services/recovery/service.ts`). Paperclip lässt die Arbeit eines pausierten Agenten schon in Ruhe, wenn der Lauf mit `agent_paused` abgebrochen ist. Lief die Prüfung aber genau zwischen "Agent pausiert" und "Lauf abgebrochen", war der Lauf noch `running`, und die Aufgabe wurde blockiert. Jetzt zählt auch ein noch laufender Lauf.
5. Labor: Der Fake-Agent nutzt gültige UUIDs als Sitzungs-ID. Mit `lab00000-…` hat Paperclip `--resume` zu Recht verweigert, das Labor hat Fortsetzen also nie getestet.

Abweichung vom Konzept: Die Weckung entsteht beim Fortsetzen, nicht beim Pausieren. Paperclip speichert abgelehnte Weckungen für pausierte Agenten nur bei Nachrichten von Menschen. Eine automatische Weckung beim Pausieren wäre verloren gegangen.

Testgetrieben, jeweils erst rot, dann grün: 7 Tests in `agent-freeze.test.ts`, 1 neuer in `run-completion.test.ts` (181 grün), 1 neuer Adaptertest `execute.interrupted-session.test.ts`, 1 neuer in `heartbeat-paused-assignee-new-task.test.ts` (5 grün). Routen-Tests 18 plus 375 grün.

## Zahlen

Je Durchlauf eine Aufgabe, Pause nach Schritt 3, 10 s Pause.

| | Vorher (LAB-222 bis 224) | Nachher (LAB-242 bis 245) |
|---|---|---|
| Aufgabe nach dem Fortsetzen erledigt | 0 von 3 | 4 von 4, auch mit Neustart in der Pause (LAB-245) |
| Status zwischendurch "blockiert", Board-Eskalation | 3 von 3 | 0 von 4 |
| Sitzungen je Aufgabe | 1 (danach nichts mehr) | 1, fortgesetzt mit `--resume` |
| Doppelt gelaufene Schritte | nicht messbar | nur der eine, der beim Pausieren lief (Schritt 3) |
| Fortsetzen bis fertig | nie | 14,4 bis 15,5 s, mit Neustart 16,2 s |

Zwischenstände auf dem Weg dahin: Mit Weckung, aber ohne die Sitzungs-Fixes fing jede Aufgabe neu an (2 Sitzungen, Schritte 1 bis 3 doppelt, 21 s bis fertig, LAB-229 bis 237). Kosten: Ohne Einfrieren war die angefangene Arbeit verloren. Jetzt wird nur der unterbrochene Schritt wiederholt.

In 1 von 4 Durchläufen (LAB-244) plante Paperclip zusätzlich einen eigenen Wiederholversuch des eingefrorenen Laufs. Er startete nie und wurde ohne Kosten verworfen, als die Aufgabe fertig war.

## Screenshots

`webscale/docs/screenshots/g1b-aufgabe-nach-fortsetzen-{light,dark}-{desktop,narrow}.png`: LAB-242 nach dem Fortsetzen. Die Zeitleiste zeigt die Pause als Wartezeit ("Paul 21s · waited 10s"). Keine Konsolenfehler.

## Offene Schwächen

- Sichere Stelle: Vincents Vorgabe "ein laufendes Werkzeug bekommt 120 s" ist noch nicht gebaut. Paperclip kennt für Claude-Agenten kein allgemeines Signal "Werkzeug läuft", die Laufereignisse enthalten keine Werkzeugschritte. Das braucht einen Haken im Adapter (eigener Schritt). Bis dahin wird der unterbrochene Schritt einmal wiederholt.
- Mia hängt im Labor seit LAB-226 im Zustand `pausing`. Ein alter Lauf von 19:32 wurde abgebrochen, bevor ein Prozess lief (`continuation_task_ownership_changed`), und Paperclips Stopp-Prüfung wartet ewig auf einen Beweis (`legacy_stop_unproven`). Nicht durch diese Mod verursacht, aber ein echter Fehler. Gemessen wurde mit Paul, Sara und Lena.
- Andere Adapter (Codex, Gemini und so weiter) bekommen die Sitzungserhaltung über Fix 2 nur, wenn sie bei einem Abbruch ihre Sitzung zurückgeben. Geprüft ist nur Claude.
