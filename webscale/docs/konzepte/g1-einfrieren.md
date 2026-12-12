# Konzept G1: Einfrieren

Stand 2026-12-11. Entwurf zur Freigabe durch Vincent, noch kein Code.

## Ziel

Ein Knopf hält alles an, ohne etwas abzubrechen. Laufende Läufe halten an einer sicheren Stelle. Sitzung, Dateien, Arbeitsbereich und offene Dienste bleiben erhalten. Danach darf Paperclip oder der ganze Server neu starten. "Fortsetzen" lässt jeden Lauf dort weitermachen, wo er stand. Auch ein Agent mit Leitungsrolle kann "Stopp" sagen. Stufe 1 ist der Wartungsmodus aus K1.

## Was Paperclip schon kann (geprüft im Code)

| Baustein | Wo | Was er tut | Lücke für G1 |
|---|---|---|---|
| Wartungsmodus (K1) | `server/src/services/task-admission.ts`, Routen `/instance/task-drain` | sperrt neue Läufe und Weckrufe, laufende Läufe dürfen zu Ende laufen | nur im Speicher, ein Neustart beendet ihn; hält Laufendes nicht an |
| Agent pausieren | `POST /agents/:id/pause` | Status `paused`, neue Weckrufe werden als Nachricht zurückgestellt | bricht laufende Läufe ab (`cancelActiveForAgent`), die Arbeit geht verloren |
| Firma pausieren, Budget-Stopp | `companies.ts`, `budgets.ts` | Firma pausieren sperrt nur Neues. Der harte Budget-Stopp bricht ab | kein Anhalten ohne Abbruch |
| Herunterfahren, native Läufe | `recovery.ts` `suspendNativeRunForShutdown`, `reattach-phase.ts` | löst den Lauf vom Server, ohne ihn abzubrechen; nach dem Neustart wird er wieder angehängt | nur für den nativen Runner; das ist das Vorbild |
| Herunterfahren, lokale CLIs (claude_local und andere) | `recovery.ts` `drainRunningRunsForShutdown` | beendet den Prozess, Lauf wird `interrupted`, ein neuer Lauf setzt per `--resume` die gespeicherte Sitzung fort | verbraucht das Wiederholungsbudget; was seit dem letzten gespeicherten Schritt passiert ist, kann fehlen |
| Heißer Neustart | `hot-restart.ts`, `prepareHotRestartShutdown` | lässt Kindprozesse leben und übernimmt sie nach dem Start | ob Ausgabe und Ende eines übernommenen CLI-Prozesses ankommen, ist nicht belegt |
| Sitzungen | `agent_task_sessions`, claude_local `--resume` | Sitzungs-ID pro Aufgabe gespeichert | reicht für "weiter, wo er war", wenn der Lauf an einer Grenze zwischen zwei Schritten hält |
| Dienste und Umgebungen | `workspace-runtime.ts`, `environment-run-orchestrator.ts` | Arbeitsbereiche bleiben pro Aufgabe; flüchtige Dienste und Leases enden mit dem Lauf | eingefrorene Läufe dürfen beides nicht verlieren |

Es gibt keinen Laufstatus "eingefroren", und nur Menschen im Board dürfen pausieren oder abbrechen.

## Vorschlag in drei Stufen

### Stufe A: Wartungsmodus, der hält (klein, umkehrbar)
- Der Wartungsmodus wird in den Instanz-Einstellungen gespeichert (bestehende Tabelle `instance_settings`, JSON-Feld `general`, keine neue Spalte nötig). Nach einem Neustart ist er wieder aktiv, bis ihn jemand aufhebt. Weckrufe, die während des Modus kommen, werden zurückgehalten und nicht verworfen. Danach laufen sie in der richtigen Reihenfolge an.
- Nutzen: Ein Deploy über `webscale/ops/` lässt nichts mehr anlaufen, auch nicht in der Sekunde nach dem Neustart.

### Stufe B: Einfrieren an der sicheren Stelle
- Neuer Zustand "eingefroren" für Läufe, umgesetzt als Vermerk in einem vorhandenen JSON-Feld des Laufs (`legacy_process_settlement`, für native Läufe gibt es schon `recoveryState`) und nicht als neuer Status. So bleibt das Schema gleich, und Stufe B lässt sich zurückdrehen.
- Sichere Stelle für lokale CLIs: zwischen zwei Werkzeugaufrufen. Paperclip liest den Ausgabestrom schon mit und erkennt, wann ein Werkzeugergebnis zurück ist. Dort hält Paperclip den Prozess an. Die Sitzung ist zu diesem Zeitpunkt gespeichert. Läuft gerade ein Werkzeug (Test, Build), wartet Paperclip höchstens eine einstellbare Zeit (Vorschlag 120 s), dann hält es trotzdem an und vermerkt, welches Werkzeug offen war.
- Wie anhalten: Prozess beenden, aber den Lauf nicht abschließen. Leases, Arbeitsbereich und die Sperre der Aufgabe bleiben auf den Lauf gebucht, flüchtige Dienste werden nicht gestoppt. Ein Neustart des Servers ändert daran nichts, weil alles in der Datenbank steht.
- Fortsetzen: derselbe Lauf bekommt einen neuen Versuch mit `--resume` und dem kurzen Hinweis "Du wurdest an dieser Stelle angehalten und fortgesetzt; das letzte Werkzeug war X." Das Wiederholungsbudget wird nicht belastet, weil es kein Fehler war.
- Native Läufe nutzen den vorhandenen Weg (`runner.suspend`, wieder anhängen).
- Agent pausieren friert ein, statt abzubrechen. Abbrechen bleibt ein eigener Knopf.

### Stufe C: Stopp durch Agenten mit Leitungsrolle
- Neue Berechtigung `freeze` in der vorhandenen Rechteliste der Agenten (`agents.permissions`, JSON, kein Schema). Ein leitender Agent darf seine Unterstellten oder eine Aufgabe einfrieren, nicht die ganze Instanz. Fortsetzen darf er nur, was er selbst eingefroren hat. Alles landet im Aktivitätsprotokoll mit Grund.
- Werkzeug für Agenten: `POST /api/agents/:id/freeze` mit Grund, gleiche Route für Menschen.

### Oberfläche
- Ein Knopf "Einfrieren" neben dem Wartungsmodus und je Agent im Leitstand (M1). Eingefrorene Kacheln zeigen eine eigene Farbe und "eingefroren seit 14:02 von Vincent, Grund …". Die Zeitleiste (M2) zeigt den eingefrorenen Abschnitt. "Warum wartet das?" (M3) nennt den Grund.

## Messplan

Szenarien im Labor, jeweils mehrere Durchläufe, geskriptete Agenten mit langen Schritten (neuer Schritt `sleep` im Fake):
1. **Einfrieren und fortsetzen ohne Neustart**: 5 Agenten mitten in Aufgaben mit je 6 Schritten, Einfrieren nach Schritt 3.
2. **Einfrieren, Server neu starten, fortsetzen**: wie 1, dazwischen `lab.sh stop` und `start`.
3. **Einfrieren während eines langen Werkzeugs** (Test läuft 60 s): wartet Paperclip die Grenze ab, hält es nach der Frist?
4. **Leitender Agent sagt Stopp**: Lena friert Paul ein, Paul hält an, Lena setzt fort.
5. **Weckrufe während des Wartungsmodus mit Neustart dazwischen**: Wie viele kommen an?

Zahlen, vorher und nachher:
- Läufe, die fortgesetzt statt abgebrochen oder neu begonnen werden (Ziel 100 %).
- Doppelt ausgeführte Schritte nach dem Fortsetzen (aus dem Laufprotokoll: Werkzeugaufrufe mit gleicher Eingabe vor und nach der Pause). Ziel 0, höchstens der eine offene Schritt aus Szenario 3.
- Verlorene oder doppelte Weckrufe über einen Neustart.
- Zeit vom Klick bis "alles steht" und vom Fortsetzen bis zum ersten neuen Schritt.
- Verbrauchtes Wiederholungsbudget (Ziel 0).
- Tokens und Kosten des fortgesetzten Laufs gegenüber einem Neubeginn (mit echtem Claude-Agent, 3 Durchläufe: Wie viel teurer ist Fortsetzen als Weiterlaufen, wie viel billiger als neu anfangen?).
- Belegte Leases und laufende Dienste vor und nach dem Einfrieren (sollen gleich bleiben).
- Klicks für einen Menschen bis "alles eingefroren" und bis "ich sehe, wer warum eingefroren ist".

Vorher ist heute messbar: Agent pausieren (bricht ab), Wartungsmodus plus Neustart (Wartungsmodus weg, laufende CLIs werden unterbrochen und wiederholt).

## Risiken und offene Fragen an Vincent

- Stufe B greift tief in den Lebenszyklus der Läufe ein. Sie ist der größte Eingriff dieser Sitzung und gehört als eigene Reihe kleiner Commits umgesetzt, jede mit Labor-Messung.
- Kein Schema: Alles passt in vorhandene JSON-Felder (`instance_settings.general`, `heartbeat_runs.legacy_process_settlement`, `agents.permissions`). Falls sich zeigt, dass ein eigener Laufstatus nötig ist, frage ich vorher.
- Frage 1: Soll "Agent pausieren" künftig einfrieren statt abbrechen? Mein Vorschlag: ja, Abbrechen als eigener Knopf.
- Frage 2: Darf ein leitender Agent nur seine Unterstellten einfrieren (Vorschlag) oder auch Gleichgestellte?
- Frage 3: Frist für ein laufendes Werkzeug, bevor trotzdem angehalten wird: 120 s?

## Entscheidung (2026-12-11)

Vincent: "Ok für G1 & G2, Pausieren soll einfrieren." Für die übrigen Fragen gelten die Vorschläge: Leitende Agenten frieren nur ihre Unterstellten ein, ein laufendes Werkzeug bekommt 120 s Frist. Umsetzung in der Reihenfolge A, B, C, jede Stufe mit eigener Messung.

## Umgesetzt: sichere Stelle (2026-12-12)

Gebaut wie vorgeschlagen, ohne Adapter-Haken: Paperclip liest den Ausgabestrom jedes Laufs mit (`run-tool-tracker.ts`) und weiß, ob gerade ein Werkzeug offen ist. Ist eins offen, friert die Pause den Lauf erst ein, wenn das Werkzeug fertig ist, höchstens nach 120 s (`PAPERCLIP_FREEZE_TOOL_GRACE_MS`). Danach steht `interruptedTool` am Lauf, und der Hinweis beim Fortsetzen nennt das Werkzeug. Entscheidung aus dem Bauch: die Frist ist ein Server-Wert, keine Einstellung in der Oberfläche, weil sie selten jemand ändern will. Messung: `webscale/docs/messungen/2026-12-12-g1-sichere-stelle.md`.
