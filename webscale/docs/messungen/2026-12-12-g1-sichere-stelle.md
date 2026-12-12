# Messung G1: Ein laufendes Werkzeug darf fertig werden (2026-12-12)

Branch: `feat/freeze-safe-point`. Konzept: `webscale/docs/konzepte/g1-einfrieren.md`, offener Punkt "sichere Stelle für laufende Werkzeuge (120 s)".

## Frage

Wird ein Agent pausiert, während ein Werkzeug läuft (ein Test, ein Build, ein langer Befehl), hält Paperclip den Lauf sofort an. Das Werkzeug wird mittendrin abgebrochen, und nach dem Fortsetzen läuft es noch einmal. Vincents Vorgabe (2026-12-11): Ein laufendes Werkzeug bekommt bis zu 120 s, dann wird trotzdem angehalten und vermerkt, welches Werkzeug offen war.

## Aufbau

- Labor A, Agent Paul, geskripteter Fake-Agent. Der Fake-Agent kann jetzt Werkzeuge mit Laufzeit spielen (`runMs`): Er meldet den Werkzeugaufruf, wartet und meldet dann das Ergebnis, wie die echte CLI im stream-json.
- `webscale/lab/freezecheck.mjs --tool-ms <ms> --hold <s>`: sechs Schritte mit je einem Werkzeug der Länge `tool-ms`. Gleich nachdem das Werkzeug von Schritt 3 begonnen hat (plus 1,5 s), pausiert das Skript Paul, wartet `hold` Sekunden und setzt ihn fort.
- Gemessen: Sekunden von der Pause bis der Lauf steht, ob das Werkzeug fertig wurde, welche Werkzeuge doppelt liefen, wie die Arbeit weiterging (`resumedVia`: der Weckruf mit dem Hinweis fürs Fortsetzen oder ein anderer Weg), Sekunden vom Fortsetzen bis fertig.
- Für die Messung mit 30 s Werkzeug ist die Frist im Labor auf 20 s gesetzt (`PAPERCLIP_FREEZE_TOOL_GRACE_MS=20000`), damit der Fall "Frist abgelaufen" in vertretbarer Zeit läuft. Standard bleibt 120 s.

## Was neu ist

1. `server/src/services/run-tool-tracker.ts`: liest den Ausgabestrom jedes Laufs mit und weiß, welches Werkzeug gerade offen ist (`tool_use` ohne passendes `tool_result`).
2. Pausieren (`agent-freeze.ts`): Ein Lauf ohne offenes Werkzeug friert sofort ein wie bisher. Ein Lauf mit offenem Werkzeug wartet im Hintergrund, bis das Werkzeug fertig ist, höchstens 120 s. Die Pause antwortet trotzdem sofort. Ist die Frist abgelaufen, steht am eingefrorenen Lauf `interruptedTool`, und der Hinweis beim Fortsetzen sagt dem Agenten: "Your Bash call was still running when you were paused and was stopped; check whether it finished before you run it again."
3. Der Lebenszyklus-Worker hielt den Lauf beim Pausieren ebenfalls an, unabhängig vom Einfrieren. Er wartet jetzt auch, solange ein Werkzeug offen ist (`run_finishing_tool`).
4. Fix (`heartbeat/retries.ts`): Ein durch Pause eingefrorener Lauf wurde nach dem Fortsetzen zusätzlich als "vorübergehender Fehler" wiederholt. Das war schon vor dieser Änderung so (Stufe B). Folge: Die Arbeit lief über die Wiederholung weiter statt über das Fortsetzen, der Hinweis fürs Fortsetzen fehlte, und die Wiederholung zählte als neuer Versuch.
5. Fix (`agent-freeze.ts`, `heartbeat.ts`): Ein Fortsetzen kurz nach einem späten Einfrieren erreichte die Aufgabe nicht ("Agent is not invokable"), weil der Lebenszyklus noch in seiner Wartezeit hing. Die Aufgabe lief erst nach knapp zwei Minuten über einen anderen Weg weiter. Jetzt stößt Paperclip den Lebenszyklus an, sobald der eingefrorene Lauf beendet ist und diesen Prozess verlassen hat, und versucht das Fortsetzen alle 2 s für bis zu drei Minuten.
6. Fix (`run-tool-tracker.ts`, `heartbeat.ts`): Der Werkzeug-Merker vergaß beendete Läufe nie. Wurde ein Lauf abgebrochen, während ein Werkzeug offen war, hielt der Lebenszyklus beim nächsten Pausieren den Agenten für "noch im Werkzeug" und wartete bis zur vollen Frist (120 s), obwohl nichts mehr lief. Jetzt vergisst der Merker einen Lauf, sobald er endet oder abgebrochen wird, und nimmt danach keine Ausgabe dieses Laufs mehr an.

Gefunden haben wir 5 und 6 mit einem Beobachter (`webscale/lab/lcwatch.sh`), der Status, Lebenszyklus-Zustand und den Grund für das Warten des Lebenszyklus sekündlich mitschreibt. Er zeigte zwei Bremsen: `run_executing_here` (der Lauf war in der Datenbank schon beendet, aber im Prozess noch eingetragen; der Lebenszyklus wartete dann bis zu 31 s) und `run_finishing_tool` an einem längst beendeten Lauf (der Merker von 6).

Testgetrieben: `run-tool-tracker.test.ts` (10), `agent-freeze.test.ts` (15, darunter das Tempo der Fortsetzungsversuche), neuer Datenbanktest in `heartbeat/retries.test.ts` (33 grün).

## Zahlen

### Vorher (alter Code, Werkzeug 8 s)

| | LAB-357 | LAB-358 |
|---|---|---|
| Pause bis Lauf steht | 1,6 s | 1,6 s |
| Werkzeug fertig geworden | nein | nein |
| Werkzeuge doppelt | ja (Schritt 3) | ja (Schritt 3) |
| Weiter über | Wiederholung | Wiederholung |

### Nachher, Werkzeug 8 s, Fortsetzen nach 4 s

Endstand des Codes, fünf Läufe (LAB-400 bis LAB-404, LAB-404 mit nur 1 s Pause):

| | LAB-400 | LAB-401 | LAB-402 | LAB-403 | LAB-404 |
|---|---|---|---|---|---|
| Pause bis Lauf steht | 6,8 s | 6,8 s | 6,8 s | 6,7 s | 6,8 s |
| Werkzeug fertig geworden | ja | ja | ja | ja | ja |
| Werkzeuge doppelt | keine | keine | keine | keine | keine |
| Weiter über | `resume_after_freeze` | `resume_after_freeze` | `resume_after_freeze` | `resume_after_freeze` | `resume_after_freeze` |
| Fortsetzen bis fertig | 28,2 s | 28,0 s | 28,0 s | 27,4 s | 27,1 s |

Die restliche Arbeit nach dem Fortsetzen sind drei Schritte mit je 8 s Werkzeug, also gut 24 s. Das Fortsetzen selbst kostet damit rund 3 s.

Zwischenstände auf dem Weg dorthin, gleicher Versuch:

| Codestand | Fortsetzen bis fertig | Bremse |
|---|---|---|
| Fortsetzen vor dem Fix in 5 (LAB-383, 384) | 117 s | Fortsetzen erreichte die Aufgabe nicht, sie lief nach knapp zwei Minuten über `issue_continuation_needed` weiter |
| Anstoßen, sobald der Lauf in der Datenbank beendet ist (LAB-386 bis 394) | 27 bis 88 s, meist 60 s | `run_executing_here`: Lauf noch im Prozess eingetragen, Lebenszyklus wartet bis 31 s |
| Anstoßen, sobald der Lauf auch den Prozess verlassen hat (LAB-396 bis 399) | 27 bis 28 s, einmal 60 s | einmal `run_finishing_tool` an einem beendeten Lauf, behoben mit 6 |
| Endstand (LAB-400 bis 404) | 27 bis 28 s | keine |

### Nachher, Werkzeug 30 s, Frist 20 s (LAB-389, Endstand LAB-405)

| | |
|---|---|
| Pause bis Lauf steht | 20,2 s (Frist) |
| Werkzeug fertig geworden | nein, nach der Frist angehalten |
| Werkzeuge doppelt | Schritt 3, einmal (erwartet: es wurde abgebrochen) |
| Vermerk am Lauf | `interruptedTool: "Bash"` |
| Hinweis beim Fortsetzen | "Your Bash call was still running when you were paused and was stopped; check whether it finished before you run it again." |
| Weiter über | `resume_after_freeze` |
| Fortsetzen bis fertig | 184 s (LAB-389), mit Endstand 124 s (LAB-405); davon vier Werkzeuge zu je 30 s |

### Gegenprobe ohne Werkzeug (LAB-390, Endstand LAB-406)

Pause bis Lauf steht 1,5 s und 1,6 s (wie vorher), weiter über `resume_after_freeze`, fertig 14 s nach dem Fortsetzen.

## Was das zeigt

- Ein Werkzeug, das innerhalb der Frist fertig wird, wird nicht mehr abgebrochen und läuft nach dem Fortsetzen nicht noch einmal.
- Läuft es länger als die Frist, hält Paperclip trotzdem an, und der Agent erfährt beim Fortsetzen, welches Werkzeug offen war.
- Die Pause selbst antwortet sofort. Der Lauf steht erst, wenn das Werkzeug fertig ist; in dieser Zeit zeigt der Agent "pausing".
- Fortsetzen nach einem späten Einfrieren dauert wieder nur so lange wie die restliche Arbeit, plus rund 3 s.
- Nebenbefund: Seit Stufe B lief das Fortsetzen meist gar nicht über den gespeicherten Weckruf, sondern über eine Wiederholung als vorübergehender Fehler. Das ist behoben.

## Was das nicht zeigt, ehrlich

- Die Agenten sind geskriptet. Ob eine echte Claude-CLI den Hinweis zum abgebrochenen Werkzeug sinnvoll nutzt, misst das nicht.
- Die Werkzeugerkennung liest das stream-json der Claude-CLI. Andere Adapter ohne diese Ausgabe frieren wie vorher sofort ein.
- Die Frist ist ein Server-Wert (Umgebungsvariable), keine Einstellung in der Oberfläche.
