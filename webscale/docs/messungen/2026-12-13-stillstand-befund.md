# Befund 2026-12-13: Aufträge an Cheff laufen nicht durch

Quelle: Live-Instanz, Auswertung vom 13.12.2026 über 519 Läufe seit dem 09.12. und 81 Aufgaben. Plan zur Behebung: `webscale/docs/plan/2026-12-13-durchlauf/`.

## Ziel

Ein Auftrag läuft durch, bis er erledigt ist. Jede offene Aufgabe hat jederzeit genau einen nächsten Handelnden, den Paperclip kennt und erreicht. Fehlt er, erkennt und behebt Paperclip das im selben Moment, in dem es entsteht. Gelöst wird das im Quellcode, nicht mit Zeitschaltuhren oder Wächtern, die nach einer Frist nachsehen.

## Zahlen

| Befund | Wert |
|---|---|
| Stillstände über 30 Minuten | 70, zusammen rund 320 Stunden |
| davon von Paperclip selbst beendet (`issue_blockers_resolved`) | 7 |
| davon erst durch Eingriff von außen beendet | 63 |
| Läufe abgebrochen mit `errorCode = issue_reassigned` | 91, davon 21 Prüfläufe (`execution_review_requested`) |
| verlorene Arbeit je Abbruch durch Neuzuweisung (Median) | 92 s |
| Zeitüberschreitungen | 43, alle bei langen Testläufen innerhalb des Laufs |
| Weckrufe `issue_unblock_requested` an den Bearbeiter selbst | mindestens 13 |
| Läufe aus Erwähnungen ohne `issueId` im `contextSnapshot` | 71 von 71 |

Selbstblockade: Der Agent setzt `blocked` mit `unblockDescriptor.owner` gleich sich selbst, wird geweckt, schreibt "warte weiter" und blockiert wieder. Erwähnungsläufe ohne `issueId` zählen nicht als Arbeit an der Aufgabe, sie tauchen in Live-Anzeige, Wartegrund und Zeitleiste nicht auf.

## Fälle

1. **WEB-90, verworfene Erwähnung.** Cheff erwähnt Lena um 12:36, Paula erwähnt Lena um 12:39 ("du kannst prüfen"). Die zweite Erwähnung fiel in die Sperre `perAgentCooldownMs` (10 Minuten, `server/src/modules/mention-wake/domain/policy.ts`) und wurde still verworfen, ohne Protokoll und ohne Hinweis. Die Kette WEB-62, WEB-83, WEB-90 stand 5 Stunden.
2. **WEB-69 und WEB-70, Fragekarte ohne Adressat.** Fragekarte `request_confirmation` "PR prüfen" ohne `addresseeAgentId`. `server/src/services/issues.ts` setzt dann den Bearbeiter als Antwortenden (`addresseeAgentId ?? issue.assigneeAgentId`), die Aufgabe gilt als "maintained action path", der Prüfer wird nie geweckt. 18 Stunden Stillstand.
3. **Menschenaktionen nur im Kommentar.** Prüfung durch Vincent und ein Recht der GitHub-App standen nur als Text in Kommentaren und wurden ihm nie zugestellt. Gleichzeitig gingen "blocked"-DMs auch für Schein-Blockaden raus.
4. **Ausgefallene Verbindung.** Slack antwortete mit 422. Routinen-Aufgaben blockierten daran dauerhaft.
5. **NODE_ENV vererbt.** Agentenläufe erben `NODE_ENV=production` vom Server. Über 1000 React-Tests scheiterten an `act(...)`, vier lokale CI-Runden waren wertlos.
6. **Warten als Text.** "startet nach WEB-26", "ich wecke dich dann": darauf kann kein Ereignis reagieren. WEB-65 und WEB-66 blieben im Backlog, obwohl WEB-26 seit zwei Tagen fertig war.
7. **Monitor-Timer als Notbehelf.** Agenten bauten sich lange Timer, weil lange Testläufe im Lauf in die Zeitüberschreitung liefen.

## Schon auf dem Server (nicht Teil dieses Auftrags)

Als Sofortmaßnahme sind neue Agenten-Anweisungen aktiv: Übergaben nur als Struktur, `blocked` nur mit anderem Zuständigen, kein Slack, `NODE_ENV` leer. Das ist Konfiguration der Instanz. Der allgemeine Teil davon wandert in Schritt 11 in den Quellcode.

## Messgrößen für das Labor

| Größe | Bedeutung |
|---|---|
| Totzeit | Minuten, in denen eine offene Aufgabe weder einen Lauf (laufend oder eingereiht) noch einen zugestellten Adressaten hat |
| Eingriffe von außen | Schritte des Messskripts, die nur nötig sind, weil Paperclip nicht von selbst weitermacht |
| verlorene Erwähnungen | Erwähnungen eines Agenten, die keinen Lauf und keinen sichtbaren Hinweis erzeugen |
| Selbstblockaden | Statuswechsel auf `blocked`, bei denen der nächste Zuständige der Bearbeiter selbst ist |
| Abbrüche durch Neuzuweisung | Läufe mit `errorCode = issue_reassigned` |

Ziel: Totzeit 0, Eingriffe 0.
