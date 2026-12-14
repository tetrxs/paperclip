# Übergabe 2026-12-13: Durchlauf (Aufgaben laufen bis fertig)

Auftrag: jede offene Aufgabe hat genau einen nächsten Handelnden, den Paperclip kennt und erreicht. Plan: `webscale/docs/plan/2026-12-13-durchlauf/` (00 bis 12). Reihenfolge 12 (Ausgang), 01, 02, 03, 04, 05, 06, 11, 07, 08, 09, 10, 12 (Ende).

## Stand

| Schritt | Zweig | Pull Request | Ergebnis |
|---|---|---|---|
| 0 Befund und Plan, 12 Labor und Ausgangsmessung | `docs/flow-through-plan` | tetrxs/paperclip#1 (Entwurf) | Totzeit 13,6 min, 9 Eingriffe, 4 von 6 Erwähnungen verloren, 3 Selbstblockaden |
| 01 Erwähnung nie verwerfen | `feat/mention-never-dropped` (auf #1 gestapelt) | tetrxs/paperclip#2 (Entwurf) | Totzeit 7,5 min, 5 Eingriffe, 0 von 2 verloren, Erwähnungsläufe 2 von 2 mit Aufgabe |

| 02 blocked nur mit anderem Zuständigen | `feat/blocked-needs-other-owner` (auf 01 gestapelt) | tetrxs/paperclip#3 (Entwurf) | Totzeit 4,5 min, 3 Eingriffe, 0 Selbstblockaden |
| 03 Fragekarte nur mit Adressat | `feat/card-addressee` (auf 02 gestapelt) | tetrxs/paperclip#4 (Entwurf) | Totzeit 3,0 min, 2 Eingriffe |
| 04 Zuständigkeit am Laufende | `feat/next-actor-at-run-end` (auf 03 gestapelt) | tetrxs/paperclip#5 (Entwurf) | Fall `stillstand` von 91 s Totzeit und 1 Eingriff auf 0 und 0, erledigt nach 9 s statt 162 bis 184 s |
| 05 Ketten sofort prüfen | `feat/chains-checked-at-once` (auf 04 gestapelt) | tetrxs/paperclip#6 (Entwurf) | Fall `pause` von 90 s Totzeit und 1 Eingriff auf 1 bis 3 s und 0, erledigt nach 7 bis 8 s statt 96 s; Summe aller 9 Fälle 3,1 min, 2 Eingriffe |

Messungen: `webscale/docs/messungen/2026-12-13-durchlauf-ausgang.md`, `2026-12-13-durchlauf-01.md`, `2026-12-13-durchlauf-02.md`, `2026-12-13-durchlauf-03.md`, `2026-12-13-durchlauf-04.md`, `2026-12-13-durchlauf-05.md`.

## Wichtig für die nächste Sitzung

- Die Zweige sind gestapelt: jeder Schritt baut auf dem vorigen auf, damit die Labormessung den Gesamtstand misst. Die Pull Requests zielen alle auf `webscale/2026.1207` und sind in Reihenfolge zu mergen (#1, dann #2, dann folgende). Es gibt hier keine CI; ich habe nichts gemergt, das entscheidet Vincent.
- Nichts ist auf dem echten Server. Migration `0518` (`mention_deliveries`) ist nur im Labor eingespielt.
- Labor: Benutzer `lab`, `LAB_HOME=/home/lab/.paperclip-lab`, Port 3199. Neustart mit `runuser -u lab -- env PATH=/opt/node24/bin:$PATH HOME=/home/lab LAB_HOME=/home/lab/.paperclip-lab bash webscale/lab/lab.sh stop` und `start`. Skripte laufen mit `labrun` (`/usr/local/bin/labrun`, startet node als `lab`). Tests mit eingebetteter Datenbank nur als `lab`, nicht als root.
- Messung: `labrun webscale/lab/durchlauf.mjs --label <name>` (etwa 2 bis 11 Minuten). Einzelner Fall: Fallname als erstes Argument.

## Aufgefallen

- `heartbeat.wakeup` liefert `null` sowohl für verworfene als auch für zurückgehaltene Weckrufe (`deferred_issue_execution`). Wer sich auf den Rückgabewert verlässt, hält einen zurückgehaltenen Weckruf für verloren. Das betrifft vermutlich auch andere Stellen und ist ein Kandidat für Schritt 04.
- Paperclip erlaubt Agenten heute nur sich selbst als Zuständigen beim Blockieren. Genau das erzeugt die Selbstblockaden; Schritt 02 dreht die Regel um.
- Schritt 04: Läufe des Fake-Agenten sind `legacy`. Deren Reparatur am Laufende hat 2 Versuche (`LEGACY_DISPOSITION_REPAIR_MAX_ATTEMPTS`), der Pfad mit 5 Versuchen und Abständen bis 8 Minuten wird nur vom Kehrlauf erreicht. Läufe mit `runtimeMode = native` nutzen `handleRunLivenessContinuation` und sind von Schritt 04 nur in der Managerprüfung berührt. Ein nicht weckbarer Bearbeiter bleibt im legacy Pfad still (`agent_not_invokable`); Kandidat für Schritt 05 oder 09.
- Der Weckgrund `source_scoped_recovery_action` hatte bis Schritt 04 keinen Absender im Code, nur die Freigabe in der Laufzuteilung. Schritt 04 nutzt ihn für den Vorgesetzten.
- Schritt 04 hatte 5 Tests in `heartbeat-process-recovery-part-2` gebrochen (alter Reparaturtext, direkte Board-Eskalation ohne Vorgesetzten). Erst der breite Testlauf in Schritt 05 zeigte das. Die Tests sind auf dem Zweig von Schritt 04 angepasst und gepusht (tetrxs/paperclip#5), der Zweig von 05 hat sie per Merge. Lehre: vor jedem Pull Request alle Testdateien laufen lassen, die die geänderten Begriffe enthalten, nicht nur die naheliegenden.
- Schritt 05: Paperclip erkennt einen pausierten Besitzer schon sofort (`stranded_assigned_issue`), gab die Aufgabe aber direkt ans Board. Das Modul `server/src/modules/flow-check/` hängt am Ereignis dieser Blockade und an `agent.status_changed` (die Aktivitäten `agent.paused`, `agent.resumed`, `agent.terminated` sind jetzt darauf abgebildet) und gibt die Aufgabe am Endglied dem Vorgesetzten, wenn jemand darauf wartet.
- Paperclip selbst: ein Lauf, der beim Pausieren mitten im Start abgebrochen wird (keine Prozessnummer, keine Abbruchquittung), hält den Agenten für immer in `pausing` (`legacy_stop_unproven`); `resume` wirkt dann nicht. Im Labor einmal passiert, dort per Datenbank quittiert. Kandidat für Schritt 09.

## Offen

- Schritte 06, 11, 07, 08, 09, 10 und die Endmessung 12. Verbleibende Totzeit im Labor: `mensch` (Schritt 06, DM an den Menschen) und `backlog` (Schritt 10). Der Fall `langjob` fehlt im Szenario bis Schritt 08.
