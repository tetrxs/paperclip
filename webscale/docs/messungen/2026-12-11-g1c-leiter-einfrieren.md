# Messung G1 Stufe C: Leitung friert ein (2026-12-11)

## Frage

Kann ein Agent mit Leitungsrolle einen Agenten unter sich mitten in der Arbeit stoppen und später wieder weitermachen lassen, ohne dass Gleichrangige, Vorgesetzte oder der gestoppte Agent selbst eingreifen können?

## Aufbau

- Labor mit eigenem PAPERCLIP_HOME, Port 3199, eingebetteter Datenbank, local_trusted.
- Firma Labor GmbH. Lena ist CEO, Paul und Sara berichten an Lena. Alle Agenten haben `canCreateAgents: true`.
- Skript `webscale/lab/leaderfreeze.mjs`. Es legt als Board je einen API-Schlüssel für Leitung, Bericht und Gleichrangige an und widerruft sie am Ende.
- Aufgabe mit sechs Werkzeugschritten zu je drei Sekunden. Der Stopp kommt, sobald Schritt 3 begonnen hat.

Geprüfte Aufrufe, jeweils mit dem Schlüssel des Agenten:

| Nr | Aufruf | Erwartet |
|---|---|---|
| 1 | Bericht pausiert Gleichrangigen | 403 |
| 2 | Bericht pausiert seine Leitung | 403 |
| 3 | Leitung pausiert Bericht ohne Begründung | 400 |
| 4 | Leitung pausiert Bericht mit Begründung, mitten in der Aufgabe | 200, Lauf eingefroren |
| 5 | Bericht setzt sich selbst fort | 403 |
| 6 | Gleichrangiger setzt Bericht fort | 403 |
| 7 | Leitung setzt Bericht fort | 200, Aufgabe wird fertig |

## Vorher (Code von `webscale/2026.1207`, LAB-250)

| Nr | Ergebnis |
|---|---|
| 1, 2 | 403 |
| 3, 4 | 403: Pausieren war nur für das Board erlaubt |
| 5, 6, 7 | 200 |

- Paul lief weiter, die Leitung konnte ihn nicht anhalten.
- Jeder Agent mit `canCreateAgents` durfte jeden pausierten Agenten fortsetzen, auch sich selbst. Das ist Paperclips eigene Regel (`agent_config:update` mit Änderungsrecht).

## Zwischenstand (erste Fassung, LAB-246)

- Die Leitung konnte einfrieren, und die Begründung landete in der Aktivität.
- Paul setzte sich aber sofort selbst fort (200), Sara ebenso (200). Der Leitungsstopp war damit wirkungslos.
- Daraufhin bindet ein Leitungsstopp alle anderen Agenten. Nur die einfrierende Leitung, ihre eigenen Leitungen oder das Board heben ihn auf. Eine Pause, nach der schon fortgesetzt wurde, bindet niemanden mehr.

## Nachher (LAB-247, 248, 249, 251)

| Lauf | Bericht | Gleichrangig | Prüfungen 1 bis 7 | Fertig | Sitzungen | Wiederholte Schritte | Fortsetzen bis fertig |
|---|---|---|---|---|---|---|---|
| LAB-247 | Paul | Sara | alle wie erwartet | ja | 1 | nur Schritt 3 | 14,4 s |
| LAB-248 | Sara | Paul | alle wie erwartet | ja | 1 | nur Schritt 3 | 14,4 s |
| LAB-249 | Paul | Sara | alle wie erwartet | ja | 1 | nur Schritt 3 | 14,4 s |
| LAB-251 | Paul | Sara | alle wie erwartet | ja | 1 | nur Schritt 3 | 14,6 s |

- Nach dem Stopp steht der Bericht auf `paused`, sein Lauf auf `cancelled` (eingefroren).
- Die Aktivität `agent.paused` nennt Lena als handelnden Agenten und enthält die Begründung.
- Schritt 3 lief beim Stopp und wird nach dem Fortsetzen einmal wiederholt. Das ist dasselbe Verhalten wie in Stufe B.

## Tests

| Prüfung | Ergebnis |
|---|---|
| `agent-freeze-authority.test.ts` | 10/10, vorher rot (Modul fehlte, danach `leaderFreezeHold` fehlte) |
| `agent-cross-tenant-authz-routes`, `board-access-denial*`, `agent-permissions-routes` | 183/183, darunter Paperclips Test, der Pausieren für Nicht-Leitungen beim Board hält |
| `typecheck-layers` | Exit 0, keine TS-Fehler |
| Screenshots Aufgabe und Agentenseite, hell und dunkel, Desktop und schmal | keine Konsolenfehler |

Screenshots: `webscale/docs/screenshots/g1c-aufgabe-*.png`. Die Oberfläche ändert sich in dieser Stufe nicht.

## Regeln, wie gebaut

- Einfrieren darf, wer in der `reportsTo`-Kette über dem Ziel steht, in derselben Firma, nicht beendet ist und `permissions.canFreezeReports` nicht auf `false` hat.
- Eine Begründung ist Pflicht, höchstens 500 Zeichen.
- Alle anderen Agenten bleiben beim bisherigen Weg: Pausieren nur durch das Board.
- Fortsetzen nach einem Leitungsstopp dürfen nur die einfrierende Leitung, die Leitungen über ihr und das Board.
- Agenten lernen das über einen neuen Abschnitt in `skills/paperclip/SKILL.md` und die API-Referenz.

## Nachtrag: Fortsetzen enger gefasst (Entscheidung 2026-12-11)

Vincent hat die Entscheidung mir überlassen. Seitdem gilt für Agenten, egal welche Rechte sie sonst haben:

- Ein Agent setzt sich nie selbst fort.
- Was ein Mensch pausiert hat, setzt nur ein Mensch fort.
- Ein Leitungsstopp bleibt bei der Leitung, ihren Leitungen und dem Board.
- Pausen durch das System (etwa das Budget) dürfen Agenten mit Änderungsrecht weiter aufheben.

Messung LAB-264 mit drei zusätzlichen Prüfungen: Das Board pausiert Paul. Paul setzt sich selbst fort: 403. Lena setzt Paul fort: 403. Das Board setzt fort: 200. Alle zehn Prüfungen wie erwartet; die Aufgabe ist in einer Sitzung fertig, 14,4 s nach dem Fortsetzen. Tests: `agent-freeze-authority` 13/13, Routentests 183/183.

## Offen

- Die sichere Stelle für laufende Werkzeuge (120 s) aus Stufe B ist weiter offen.
