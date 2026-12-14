# 03 Fragekarte nur mit Adressat

## Was

Fragekarten (`request_confirmation`, `ask_user_questions` und gleichartige), die ein Agent anlegt, haben immer einen Adressaten, der nicht der Bearbeiter ist. Fehlt er, setzt Paperclip ihn: Prüfer der aktuellen Prüfstufe, sonst Vorgesetzter (`reportsTo`), sonst `responsibleUserId` bzw. der verantwortliche Mensch der Firma. Der Rückfall auf den Bearbeiter in der Prüfungs-Aufmerksamkeit fällt weg.

## Beleg

WEB-69 und WEB-70: Karte "PR prüfen" ohne `addresseeAgentId`. Die Prüfungs-Aufmerksamkeit nahm den Bearbeiter als Antwortenden, die Aufgabe galt als "maintained action path", der Prüfer wurde nie geweckt. 18 Stunden Stillstand.

## Referenzen

- `server/src/services/issues.ts` `listIssueReviewAttentionMap` (um Zeile 4845), Zeile um 5258: `candidateAgentId = interactionAudience?.addresseeAgentId ?? issue.assigneeAgentId`. Das ist nur die Anzeige des Antwortenden; Zustände `covered` und `stalled` um 5296 bis 5318.
- `server/src/services/issue-thread-interactions.ts` (um Zeile 5568): gespeichert wird `addresseeAgentId: data.addresseeAgentId ?? null`.
- `server/src/services/recovery/issue-graph-liveness.ts` `classifyIssueGraphLiveness`, `createIssueReviewPathClassifier`: welche Pfade als gepflegt gelten.
- `server/src/services/recovery/review-path-recovery.ts`, `review-path-recovery-escalation.ts`.
- `server/src/modules/board-notify/domain/classify.ts`: `question_open` nur für Karten ohne Agenten-Adressat (Mensch bekommt DM).
- Prüfstufen: `server/src/services/issue-execution-policy.ts` `parseIssueExecutionState`.

## Wie entwickeln

1. Reine Funktion `resolveInteractionAddressee(facts)`: Ersteller, Bearbeiter, angegebener Adressat, Teilnehmer der aktuellen Prüfstufe, `reportsTo` des Bearbeiters, verantwortlicher Mensch. Ergebnis Agent oder Mensch. Unit-Tests zuerst.
2. Beim Anlegen durch einen Agenten: Adressat gleich Bearbeiter wird durch die Regel ersetzt (oder 422, wenn kein anderer existiert, mit Anleitung). Menschen als Adressat gehen wie bisher an `board-notify`.
3. `listIssueReviewAttentionMap`: kein Rückfall auf `issue.assigneeAgentId`. Ohne Adressat zählt die Karte nicht als gepflegter Pfad.
4. Ein Agenten-Adressat wird geweckt (vorhandener Weg `interaction_pending`, der seit G2 D auf der fremden Aufgabe laufen darf).

## Wie prüfen

- Unit-Tests für die Regel.
- Integrationstest: Agent legt Karte ohne Adressat in einer Aufgabe mit Prüfstufe an; Prüfer wird gespeichert und geweckt.
- Labor `durchlauf`, Fall "Karte ohne Adressat": Totzeit vorher und nachher.

## Nachtrag

- Die Regel steht in `server/src/services/interaction-addressee.ts` (`resolveInteractionAddressee`) und wird in `issueThreadInteractionService.create` angewandt, bevor Idempotenz und Adressatenprüfung laufen.
- Prüfer ist der aktuelle Teilnehmer der Prüfstufe (`executionState.currentParticipant`), sonst der erste Teilnehmer einer Stufe der `executionPolicy`. Der verantwortliche Mensch ist `responsibleUserId` des Laufs, der die Karte anlegt.
- Nie gewählt werden: der Bearbeiter, der anlegende Agent, pausierte, beendete oder noch nicht freigegebene Agenten.
- Karten, die nur ein Mensch beantworten darf (Werkzeugfreigabe, Geheimnis, Qualitätsprüfung, Auflösungsregel `human_only`), gehen nur an einen Menschen. Paperclip verbietet für sie Agenten als Adressaten.
- Ein gewählter Kandidat wird nur übernommen, wenn er antworten kann: ein Mensch muss die Prüfung `assertInteractionAddresseeUserAvailable` bestehen, ein Agent aufrufbar sein. Sonst bleibt die Karte wie angefragt. So scheitert das Anlegen nie an der Regel.
- Abweichung: Findet Paperclip niemanden außer dem Bearbeiter, gibt es keine 422, die Karte bleibt wie angefragt. Bauchentscheid: eine Karte abzulehnen, weil eine Firma keinen Vorgesetzten und keinen Menschen hat, hält Arbeit auf; Schritt 04 erkennt den fehlenden nächsten Handelnden am Laufende.
- Verworfen: Fragen vom Typ `ask_user_questions` zuerst an den Menschen zu schicken. Agenten nutzen diese Karte auch für Prüfungen unter Agenten (WEB-69/70); die Reihenfolge Prüfer, Vorgesetzter, Mensch gilt deshalb für alle Karten. Fragen im Agenten-Chat gehen wie bisher an den Besitzer des Gesprächs.
- Die Prüfungsanzeige (`listIssueReviewAttentionMap`) zeigt den Bearbeiter nicht mehr als Antwortenden; der Test `issue-review-attention` erwartete das alte Verhalten und ist angepasst. Die Einstufung als "gepflegter Pfad" in `issue-graph-liveness.ts` ist unverändert: sie wird von der Wiederherstellung an vielen Stellen genutzt, und neue Karten von Agenten haben jetzt immer einen Adressaten.
- Das Wecken des Adressaten nutzt den vorhandenen Weg; im Labor wurde Lena geweckt und hat geantwortet.
