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
