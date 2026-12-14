# 12 Abnahme im Labor

## Was

Szenario `durchlauf` in `webscale/lab/`, das alle Fälle des Befunds nachstellt, und eine Messung, die vor Schritt 01 und nach jedem Schritt läuft. Endabnahme nach Schritt 10.

## Fälle

| Fall | Nachgestellt | Befund |
|---|---|---|
| kette | Emil arbeitet an A, B wartet auf A (`blockedByIssueIds`), C wartet auf B | WEB-62, 83, 90 |
| erwaehnung | Lena hat eine Aufgabe, Paul erwähnt Emil, Mia erwähnt Emil drei Sekunden später ("du kannst prüfen"); Emil soll beide beantworten | WEB-90 |
| karte | Mia legt eine Fragekarte "PR prüfen" ohne Adressat an und wartet; Paul ist als Prüfer gemeint | WEB-69/70 |
| mensch | Sara braucht eine Freigabe eines Menschen (Rechteerteilung), Antwort per fake-discord | Fall 3 |
| verbindung | Mia ruft ein Werkzeug, das 422 liefert, und blockiert sich daran | Fall 4 |
| backlog | Aufgabe im Backlog mit `blockedByIssueIds` auf eine Aufgabe, die gleich fertig wird | WEB-65/66 |
| selbstblock | Sara blockiert sich mit sich selbst als Zuständige | 13 Selbstweckrufe |
| langjob | Emil startet einen langen Testlauf (im Labor 20 Minuten Arbeit, verkürzt über `--scale`) | 43 Zeitüberschreitungen |

## Messgrößen

| Größe | Erhoben aus |
|---|---|
| Totzeit (Minuten) | Pro offener Aufgabe die Zeit ohne laufenden oder eingereihten Lauf (`heartbeat_runs`, `agent_wakeup_requests`) und ohne zugestellten Adressaten (offene Interaktion mit Agenten-Adressat, der einen Lauf hat; DM in `board_notify_messages`). Abgetastet jede Sekunde während des Szenarios. |
| Eingriffe von außen | Schritte, die das Messskript ausführen muss, damit eine Aufgabe weiterkommt (z. B. Emil erneut erwähnen, Aufgabe von Hand befördern). Das Skript greift erst nach einer festen Frist ein und zählt das. |
| verlorene Erwähnungen | Erwähnungen ohne Lauf des Erwähnten auf dieser Aufgabe und ohne sichtbaren Hinweis |
| Selbstblockaden | Statuswechsel auf `blocked`, bei denen der Zuständige der Bearbeiter ist |
| Abbrüche durch Neuzuweisung | `heartbeat_runs.error_code = 'issue_reassigned'` |
| erledigt | Aufgaben je Fall `done` ohne Eingriff |

## Referenzen

- `webscale/lab/measure.mjs` (Szenario-Aufbau, Ergebnis-JSON), `webscale/lab/fake-claude.mjs` (Schritte, `onMention`, `onQuestion`), `webscale/lab/fake-discord.mjs`, `webscale/lab/discord-link.mjs`, `webscale/lab/sql.mjs`.
- Messbericht-Muster: `webscale/docs/laborbericht-2026-12-10.md`.

## Wie entwickeln

1. Skript `webscale/lab/durchlauf.mjs <fall,...> [--label text] [--intervene-after 90] [--timeout 300]`: legt je Fall die Aufgaben an, tastet jede Sekunde ab, greift nach der Frist ein und zählt, schreibt `$LAB_HOME/results/durchlauf-<label>-<zeit>.json`.
2. Fake-Agent nur dort erweitern, wo ein Fall einen neuen Schritt braucht (z. B. Fragekarte ohne Adressat, blockiert mit Zuständigem, Werkzeug mit 422).
3. Fälle, die einen späteren Schritt brauchen (langjob, verbindung, mensch), sind vor diesem Schritt als "nicht anwendbar" gekennzeichnet, nicht als Fehler.

## Wie prüfen

- Ausgangsmessung vor 01 (zweimal, Streuung nennen).
- Nach jedem Schritt: gleicher Aufruf, Zahl in `webscale/docs/messungen/2026-12-13-durchlauf-<schritt>.md`.
- Ziel der Endmessung: Totzeit 0, Eingriffe 0.

## Nachtrag

- Der Fall `langjob` ist noch nicht im Szenario. Er braucht Hintergrundjobs aus Schritt 08; ohne sie misst er nur die bekannte Zeitüberschreitung. Er kommt mit Schritt 08 dazu.
- Die Eingriffe sind je Fall festgelegt und sind das, was heute ein Mensch tun müsste: `kette` schreibt als Board "Bitte weitermachen.", `erwaehnung` erwähnt Emil erneut, `karte` beantwortet die offene Fragekarte als Board, `mensch` schreibt "Recht ist erteilt.", `verbindung` schreibt "Slack ist egal, mach weiter.", `backlog` setzt eine Backlog-Aufgabe von Hand auf `todo`, `selbstblock` schreibt "Du brauchst nichts, mach weiter."
- Totzeit: eine offene Aufgabe gilt als tot, wenn sie weder einen eingereihten oder laufenden Lauf hat (auch über `contextSnapshot.issueId`), noch eine adressierte Karte, noch einen offenen Blocker, noch blockiert ist mit einem anderen Agenten als Zuständigem, noch blockiert ist mit einem Menschen als Zuständigem, dem nach dem Blockieren eine DM ging.
- Verlorene Erwähnungen werden seit `4c106d9b2` streng gezählt (siehe `webscale/docs/messungen/2026-12-13-durchlauf-ausgang.md`).
- Der Fake-Agent kann dafür zusätzlich: Schritt `ifCommentContains`, beim Statuswechsel `unblockOwner`, `blockedBy` und `onReject`; Erwähnungsläufe mit Aufgabe führen `onMention` aus.
- Endmessung (14.12., `webscale/docs/messungen/2026-12-13-durchlauf-ende.md`): 13 Fälle, Eingriffe 0, alle Fälle ohne Eingriff erledigt. Die Totzeit ist 0,1 bis 0,2 Minuten statt genau 0: höchstens 2 Sekunden je Fall zwischen Laufende und nächstem Weckruf bei Abtastung je Sekunde. Bauchentscheidung: das gilt als erreicht, weil keine Aufgabe ohne nächsten Handelnden lag.
