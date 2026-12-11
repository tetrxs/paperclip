# Messung G1 Stufe A: Wartungsmodus übersteht einen Neustart (2026-12-11)

Branch: `feat/freeze`. Konzept: `webscale/docs/konzepte/g1-einfrieren.md`, Stufe A.

## Szenario

`webscale/lab/drainrestart.mjs` in drei Schritten, dazwischen ein echter Neustart des Labors (`lab.sh stop`, `lab.sh start`, also SIGTERM an den Server wie bei einem Update):
1. `start`: Wartungsmodus an, dann drei Aufgaben an Mia, Paul und Sara. Paperclip legt je einen Lauf als `queued` an und hält ihn zurück.
2. Neustart.
3. `check` (10 s nach dem Start): Ist der Wartungsmodus noch an? Wie viele der zurückgehaltenen Aufgaben sind trotzdem gelaufen?
4. `release`: Wartungsmodus aus. Laufen alle drei, und zwar genau einmal?

## Was es vorher gab

Der Wartungsmodus (K1, `server/src/services/task-admission.ts`) stand nur im Speicher des Serverprozesses. Ein Neustart beendete ihn, das stand so auch in `webscale/README.md`. Zurückgehaltene Weckrufe gehen nicht verloren, sie liegen als `queued` in der Datenbank.

## Was neu ist

`server/src/services/task-drain-persistence.ts` schreibt den Wartungsmodus eines Menschen bei jeder Änderung nach `<Instanzordner>/task-drain.json` und löscht die Datei, wenn er endet oder abläuft. `server/src/index.ts` liest sie beim Start, bevor ein Lauf starten kann, und setzt den Wartungsmodus wieder (Log: "maintenance mode restored after restart"). Der Wartungsmodus für den Ruhezustand in der Cloud (`purpose: idle`) gehört zu einem Prozess und wird nicht gespeichert. Eine kaputte oder abgelaufene Datei wird verworfen.

Abweichung vom Konzept: Gespeichert wird in einer Datei im Instanzordner statt in `instance_settings.general`. Paperclip normalisiert `general` beim Speichern und verwirft unbekannte Felder. Der Wartungsmodus wäre beim nächsten Ändern einer Einstellung verschwunden. Die Datei folgt dem Muster von `hot-restart-intent.json`. Kein Schema, nichts in der Datenbank.

Testgetrieben: 5 Tests in `task-drain-persistence.test.ts`, erst rot (Modul fehlte), dann grün. Vorhandene Tests zum Wartungsmodus und zur Planung: 125 grün.

## Zahlen

| | Vorher (2 Durchläufe, LAB-207 bis 212) | Nachher (3 Durchläufe, LAB-213 bis 221) |
|---|---|---|
| Wartungsmodus nach dem Neustart noch an | nein, 0 von 2 | ja, 3 von 3 |
| Zurückgehaltene Aufgaben, die während der Wartung trotzdem liefen | 3 von 3 je Durchlauf, alle in den ersten 12 s nach dem Start | 0 von 3 je Durchlauf |
| Nach dem Aufheben erledigt | (schon vorher gelaufen) | 3 von 3 nach 6,0 bis 6,2 s |
| Läufe je Aufgabe | 1 | 1, keine verlorenen oder doppelten |
| Banner "Maintenance mode" nach dem Neustart | fehlte | da, hell und dunkel, ohne Konsolenfehler |

Tokens und Kosten: unverändert, die Mod verschiebt nur den Zeitpunkt.

## Screenshots

`webscale/docs/screenshots/g1a-wartung-nach-neustart-{light,dark}-{desktop,narrow}.png`: Dashboard direkt nach dem Neustart, Banner oben.

## Offene Schwächen

- Mehrere Serverprozesse auf einer Instanz teilen sich die Datei nicht über Rechner hinweg. Für unseren einen Server reicht das.
- Wer den Server mit einem anderen `PAPERCLIP_HOME` startet, sieht den Wartungsmodus nicht.
- `webscale/ops/active-runs.mjs` fragt den Status `claimed` ab, den es nicht gibt (harmlos, aufgefallen bei der Recherche).
