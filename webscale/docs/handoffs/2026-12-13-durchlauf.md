# Übergabe 2026-12-13: Durchlauf (Aufgaben laufen bis fertig)

Auftrag: jede offene Aufgabe hat genau einen nächsten Handelnden, den Paperclip kennt und erreicht. Plan: `webscale/docs/plan/2026-12-13-durchlauf/` (00 bis 12). Reihenfolge 12 (Ausgang), 01, 02, 03, 04, 05, 06, 11, 07, 08, 09, 10, 12 (Ende).

## Stand

| Schritt | Zweig | Pull Request | Ergebnis |
|---|---|---|---|
| 0 Befund und Plan, 12 Labor und Ausgangsmessung | `docs/flow-through-plan` | tetrxs/paperclip#1 (gemergt) | Totzeit 13,6 min, 9 Eingriffe, 4 von 6 Erwähnungen verloren, 3 Selbstblockaden |
| 01 Erwähnung nie verwerfen | `feat/mention-never-dropped` (auf #1 gestapelt) | tetrxs/paperclip#2 (gemergt) | Totzeit 7,5 min, 5 Eingriffe, 0 von 2 verloren, Erwähnungsläufe 2 von 2 mit Aufgabe |

| 02 blocked nur mit anderem Zuständigen | `feat/blocked-needs-other-owner` (auf 01 gestapelt) | tetrxs/paperclip#3 (gemergt) | Totzeit 4,5 min, 3 Eingriffe, 0 Selbstblockaden |
| 03 Fragekarte nur mit Adressat | `feat/card-addressee` (auf 02 gestapelt) | tetrxs/paperclip#4 (gemergt) | Totzeit 3,0 min, 2 Eingriffe |
| 04 Zuständigkeit am Laufende | `feat/next-actor-at-run-end` (auf 03 gestapelt) | tetrxs/paperclip#5 (gemergt) | Fall `stillstand` von 91 s Totzeit und 1 Eingriff auf 0 und 0, erledigt nach 9 s statt 162 bis 184 s |
| 05 Ketten sofort prüfen | `feat/chains-checked-at-once` (auf 04 gestapelt) | tetrxs/paperclip#6 (gemergt) | Fall `pause` von 90 s Totzeit und 1 Eingriff auf 1 bis 3 s und 0, erledigt nach 7 bis 8 s statt 96 s; Summe aller 9 Fälle 3,1 min, 2 Eingriffe |
| 06 Eingang des Menschen | `feat/human-inbox` (von `webscale/2026.1207`) | tetrxs/paperclip#7 (gemergt) | DM "Action needed" mit Knöpfen; Schein-Blockade ohne DM; bei nicht zustellbarer DM erledigt nach 5 bis 6 s statt 94 bis 95 s mit Eingriff; Summe 1,6 min, 1 Eingriff |
| 11 Regeln in den Quellcode | `feat/rules-in-source` (von `webscale/2026.1207`) | tetrxs/paperclip#8 (gemergt) | Jeder Agentenlauf bekommt die Übergaberegeln im Skill und kein `NODE_ENV` des Servers (vorher 0 von 10 Läufen, nachher 60 von 60); mitgelieferte Skills erreichen bestehende Firmen wieder; Summe unverändert 1,6 bis 1,7 min, 1 Eingriff |
| 07 Prüfung ohne Neuzuweisung | `feat/review-without-reassign` (von `webscale/2026.1207`) | tetrxs/paperclip#9 (gemergt) | Keine Abbrüche durch Neuzuweisung mehr; Owner einer Blockade kommt zum Zug (`schein` erledigt nach 8 s statt hängend); Übergabenotiz bleibt erhalten; Summe 1,6 bis 1,7 min, 1 Eingriff, 11 von 11 Fällen erledigt |
| 08 Lange Jobs als Ereignis | `feat/long-jobs-as-events` (von `webscale/2026.1207`) | tetrxs/paperclip#10 (gemergt) | Hintergrundjobs an der Aufgabe; Fall `langjob` erledigt nach 24 s statt hängend, 0 statt 3 Zeitüberschreitungen, keine DM "Run failed"; Summe 1,6 bis 1,7 min, 1 Eingriff, 12 von 12 Fällen erledigt |
| 09 Störung statt Blockade | `fix/disruption-not-blockade` (von `webscale/2026.1207`) | tetrxs/paperclip#11 (gemergt) | Kaputte App: 1 statt 2 Aufrufe, 1 DM "App failing" statt keiner, folgende Agenten machen ohne die App weiter; Paul hängt nicht mehr in `pausing`; Summe 1,6 min, 1 Eingriff, 12 von 12 Fällen erledigt, ohne Handgriff |
| 10 Abhängigkeiten und Backlog | `feat/dependencies-and-backlog` (von `webscale/2026.1207`) | tetrxs/paperclip#12 (gemergt) | Wartende Aufgabe im Backlog rückt nach `todo`, wenn der letzte Blocker fertig ist; Warten nur im Text lehnt Paperclip bei Agenten mit 422 ab, der Agent verbindet; `backlog` und `textwarten` 0 statt 90 s Totzeit; Summe 0,1 bis 0,2 min, 0 Eingriffe, 13 von 13 Fällen erledigt |
| 12 Endmessung | `docs/final-measurement` (von `webscale/2026.1207`) | tetrxs/paperclip#13 (gemergt) | Stand b850f6077: 13 Fälle, Totzeit 0,2 und 0,1 min (Ausgang 13,6), 0 Eingriffe (Ausgang 9), 0 verlorene Erwähnungen, 0 Selbstblockaden, 0 Zeitüberschreitungen |

Messungen: `webscale/docs/messungen/2026-12-13-durchlauf-ausgang.md`, `2026-12-13-durchlauf-01.md`, `2026-12-13-durchlauf-02.md`, `2026-12-13-durchlauf-03.md`, `2026-12-13-durchlauf-04.md`, `2026-12-13-durchlauf-05.md`, `2026-12-13-durchlauf-06.md`, `2026-12-13-durchlauf-11.md`, `2026-12-13-durchlauf-07.md`, `2026-12-13-durchlauf-08.md`, `2026-12-13-durchlauf-09.md`, `2026-12-13-durchlauf-10.md`, `2026-12-13-durchlauf-ende.md`.

## Wichtig für die nächste Sitzung

- Vincent hat am 14.12. erlaubt, die Pull Requests zu mergen: #1 bis #10 sind in Reihenfolge mit Merge-Commits in `webscale/2026.1207`. Ab Schritt 06 zweigt jeder Schritt direkt von `webscale/2026.1207` ab. Es gibt hier keine CI.
- Nichts ist auf dem echten Server. Migrationen `0518` (`mention_deliveries`), `0519` (`issue_background_jobs`) und `0520` (`connection_incidents`) sind nur im Labor eingespielt.
- Labor: Benutzer `lab`, `LAB_HOME=/home/lab/.paperclip-lab`, Port 3199. Neustart mit `runuser -u lab -- env PATH=/opt/node24/bin:$PATH HOME=/home/lab LAB_HOME=/home/lab/.paperclip-lab NODE_ENV=production bash webscale/lab/lab.sh stop` und `start` (seit Schritt 11 mit `NODE_ENV=production`, damit eine Vererbung an Agenten auffiele; `$LAB_HOME/envs/<runId>.json` zeigt je Agentenlauf `NODE_ENV` und Skill). API-Aufrufe als Board nur als Benutzer `lab` (der Server vertraut nur Prozessen desselben Benutzers). Skripte laufen mit `labrun` (`/usr/local/bin/labrun`, startet node als `lab`). Tests mit eingebetteter Datenbank nur als `lab`, nicht als root.
- Messung: `labrun webscale/lab/durchlauf.mjs --label <name>` (etwa 2 bis 11 Minuten). Einzelner Fall: Fallname als erstes Argument. Seit Schritt 08 zwölf Fälle (neu `uebergabe` in 07, `langjob` in 08). Seit Schritt 09 hängt Paul nach dem Fall `pause` nicht mehr; kein Zurücksetzen nötig. Der Fall `verbindung` braucht die Fake-App: `runuser -u lab -- env PATH=/opt/node24/bin:$PATH node webscale/lab/fake-mcp.mjs &` (Port 3197); das Skript legt die Verbindung "Team-Chat" bei Bedarf an. Vor einer Messung offene Störungen schließen (`update connection_incidents set status='closed', closed_at=now() where status='open'`), sonst lassen alle Agenten die App aus.

## Aufgefallen

- `heartbeat.wakeup` liefert `null` sowohl für verworfene als auch für zurückgehaltene Weckrufe (`deferred_issue_execution`). Wer sich auf den Rückgabewert verlässt, hält einen zurückgehaltenen Weckruf für verloren. Das betrifft vermutlich auch andere Stellen und ist ein Kandidat für Schritt 04.
- Paperclip erlaubt Agenten heute nur sich selbst als Zuständigen beim Blockieren. Genau das erzeugt die Selbstblockaden; Schritt 02 dreht die Regel um.
- Schritt 04: Läufe des Fake-Agenten sind `legacy`. Deren Reparatur am Laufende hat 2 Versuche (`LEGACY_DISPOSITION_REPAIR_MAX_ATTEMPTS`), der Pfad mit 5 Versuchen und Abständen bis 8 Minuten wird nur vom Kehrlauf erreicht. Läufe mit `runtimeMode = native` nutzen `handleRunLivenessContinuation` und sind von Schritt 04 nur in der Managerprüfung berührt. Ein nicht weckbarer Bearbeiter bleibt im legacy Pfad still (`agent_not_invokable`); Kandidat für Schritt 05 oder 09.
- Der Weckgrund `source_scoped_recovery_action` hatte bis Schritt 04 keinen Absender im Code, nur die Freigabe in der Laufzuteilung. Schritt 04 nutzt ihn für den Vorgesetzten.
- Schritt 04 hatte 5 Tests in `heartbeat-process-recovery-part-2` gebrochen (alter Reparaturtext, direkte Board-Eskalation ohne Vorgesetzten). Erst der breite Testlauf in Schritt 05 zeigte das. Die Tests sind auf dem Zweig von Schritt 04 angepasst und gepusht (tetrxs/paperclip#5), der Zweig von 05 hat sie per Merge. Lehre: vor jedem Pull Request alle Testdateien laufen lassen, die die geänderten Begriffe enthalten, nicht nur die naheliegenden.
- Schritt 05: Paperclip erkennt einen pausierten Besitzer schon sofort (`stranded_assigned_issue`), gab die Aufgabe aber direkt ans Board. Das Modul `server/src/modules/flow-check/` hängt am Ereignis dieser Blockade und an `agent.status_changed` (die Aktivitäten `agent.paused`, `agent.resumed`, `agent.terminated` sind jetzt darauf abgebildet) und gibt die Aufgabe am Endglied dem Vorgesetzten, wenn jemand darauf wartet.
- Paperclip selbst: ein Lauf, der beim Pausieren mitten im Start abgebrochen wird (keine Prozessnummer, keine Abbruchquittung), hält den Agenten für immer in `pausing` (`legacy_stop_unproven`); `resume` wirkt dann nicht. Im Labor einmal passiert, dort per Datenbank quittiert. Kandidat für Schritt 09.

- Schritt 06: der genannte Owner einer Blockade, der nicht Bearbeiter ist, wird zwar geweckt (`issue_unblock_requested`), sein Lauf aber vor dem Start mit `issue_assignee_changed` abgebrochen. Er kommt nie zum Zug (Laborfall `schein`). Gehört zu Schritt 07; der Zählfall im Labor wertet solche Aufgaben noch als lebendig.
- Schritt 06: `enqueueWakeup` gibt beim Weckruf des Vorgesetzten direkt nach dem Lauf des Bearbeiters keinen Lauf zurück, obwohl der Lauf kommt. `handNextActorRepairToManager` meldet dann `unavailable`; in 04 kann das eine überflüssige Board-Eskalation auslösen. Kandidat für Schritt 09 (siehe auch der erste Punkt oben).
- Labor: der Fake-Discord läuft als Hintergrundjob (`labrun webscale/lab/fake-discord.mjs`, mit `--status 403` für Zustellfehler). Die Datei `discord-dms.jsonl` nur als `lab` leeren (`runuser -u lab -- truncate -s0 ...`), sonst gehört sie root und der Fake stürzt ab.

- Schritt 11: Paperclip legte installierte mitgelieferte Skills seit paperclipai/paperclip#18334 für immer auf ihre erste Version fest; Server-Updates kamen bei bestehenden Firmen nie an. Behoben (Plan 11, Nachtrag Punkt 5). Auf dem echten Server übernimmt die Firma den neuen Paperclip-Skill beim ersten Lauf nach dem Update von selbst, ohne Handgriff.
- Schritt 07: `defaultReviewers` als Firmeneinstellung ist nicht gebaut (Schemaänderung, Plan 07 Nachtrag Punkt 5). Mehrere Prüfer nacheinander kann die `executionPolicy` einer Aufgabe schon. Mit Vincent klären, ob er es als eigenen Schritt will.
- Typprüfung ab Schritt 08: `npx tsc --noEmit -p tsconfig.build.json --singleThreaded` (TypeScript 7 läuft nativ, `NODE_OPTIONS` wirkt nicht; parallel braucht die Prüfung über 11 GB und wird beendet, einzeln etwa 9 GB in 72 s). Ein abgebrochener Aufruf hinterlässt den nativen Prozess; mit `ps aux | grep typescript-linux` nachsehen und beenden. Keine Labortests mit eingebetteter Datenbank laufen lassen, während der Laborserver neu startet: der Testserver kann den Port 54329 belegen, dann verweigert das Labor den Start ("data directory belongs to another instance").
- Typprüfung: `npx tsc --noEmit -p .` im Server sprengt den Speicher dieser Sitzung, seit das Paket `@paperclipai/paperclip-runner` gebaut ist (ohne Build: hunderte Folgefehler TS2307). `npx tsc --noEmit -p tsconfig.build.json` prüft den Quelltext ohne Tests und reicht. `paperclip-skill-utils.test.ts` nur vom Wurzelverzeichnis aus starten.

## Verbund (Wunsch vom 14.12.)

Erster Befund aus dem Code, im Labor noch nicht nachgestellt: der Agent-Chat mit dem Stellvertreter eines Partner-Agenten kann nie antworten. Die Chat-Aufgabe gehört dem Stellvertreter, der nie läuft (`server/src/modules/agent-lifecycle/index.ts`, `heartbeat/queue.ts`), die Oberfläche wartet auf seinen Lauf (`ui/src/hooks/useRunnerSubmission.ts`, nach 10 s "Taking longer than usual"), und der Server schickt nichts zum Partner (`server/src/modules/federation/application/use-cases.ts` `onCommentCreated` leitet nur Erwähnungen in Aufgaben eigener geteilter Agenten weiter). Netz: die einladende Seite muss erreichbar sein; ist keine Seite erreichbar, gibt es keinen Weg (kein Vermittler). Fallen: eine Adresse `localhost` lässt die Erreichbarkeitsprobe den eigenen Server treffen; `handleExchange` gibt keine wartenden Nachrichten zurück; Fehler zeigt nur die Partnerkarte. Labor: zweiter Server mit `LAB_HOME=/home/lab/.paperclip-lab-b LAB_PORT=3399`, Szenarien `webscale/lab/verbund/g3run.mjs`.

Stand Verbund:

| Schritt | Zweig | Pull Request | Ergebnis |
|---|---|---|---|
| V0 Befund und Plan | `feat/federation-chat` | mit V1 | Chat kommt nie an; beide abgeschottet: Koppeln abgelehnt |
| V1 Chat mit Partner-Agent | `feat/federation-chat` (von `webscale/2026.1207`) | tetrxs/paperclip#14 (gemergt) | Chat bei B nach 0,6 bis 0,7 s, Antwort im Chat nach 1,5 bis 2,7 s; Frage unverändert, fertig nach 4,3 bis 5,0 s; Messung `2026-12-14-verbund-v1.md` |
| V2 Vermittler | `feat/federation-relay` (von `webscale/2026.1207`) | tetrxs/paperclip#15 (Entwurf) | Beide abgeschottet: vorher Koppeln abgelehnt, nachher gekoppelt; Frage fertig nach 5,9 bis 7,6 s, Chat nach 2,0 bis 2,3 s, alles über den Vermittler; Vermittler-Neustart ohne Verlust, erste Nachricht nach 14 s; Messung `2026-12-14-verbund-v2.md` |

Labor B: `LAB_HOME=/home/lab/.paperclip-lab-b LAB_PORT=3399`, eingebettete Datenbank auf 54330. Vor einer Verbundmessung frisch koppeln (`labrun webscale/lab/verbund/g3run.mjs setup`), sonst merkt sich der Fake erledigte Schritte aus alten Sitzungen. Vermittler im Labor: `runuser -u lab -- env PATH=/opt/node24/bin:$PATH HOME=/home/lab npx tsx scripts/federation-relay.ts --port 3499` aus `server/`, Netzlage `G3_FIREWALL=both` (Vermittler `G3_RELAY`, Standard Port 3499). Als Nächstes V3 (einfache Einrichtung, Zustand je Kopplung) und V4 (Testmatrix).

## Offen

- Der Durchlauf ist abgeschlossen (Endmessung `2026-12-13-durchlauf-ende.md`). Einspielen auf dem echten Server nur nach Vincents Go über `webscale/ops/`. Als Nächstes der Verbund (G3): Vincent will die Zusammenarbeit zweier abgeschotteter Server ausgiebig testen und verbessern (Chat mit Partner-Agent hing bei "taking longer than usual"; Befund siehe oben). Seit Schritt 10 kein Fall mehr mit Eingriff von außen; das Szenario hat 13 Fälle (neu `textwarten`).
- Schritt 10: Punkt 3 des Plans (Weckruf an den Leiter, wenn eine Teilaufgabe fertig ist) ist bewusst nicht gebaut (Plan 10, Nachtrag Punkt 8). Im Labor beobachten.
- Fake-Discord und Fake-App laufen im Labor nicht dauerhaft; vor einer Messung prüfen, ob die Ports 3299 und 3197 antworten, sonst neu starten.
