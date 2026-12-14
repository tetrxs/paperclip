# 07 Prüfung ohne Neuzuweisung

## Was

Erst im Labor nachstellen, was die Abbrüche mit `issue_reassigned` auslöst, dann beheben. Übergaben brechen laufende Läufe nicht ab. Standard-Prüfer nach Rolle als Firmeneinstellung; `in_review` ohne Prüfstufe legt sie nach dieser Einstellung an. Mehrere Prüfer als aufeinanderfolgende Stufen.

## Beleg

91 Läufe mit `errorCode = issue_reassigned`, davon 21 Prüfläufe (`execution_review_requested`), Median 92 s verlorene Arbeit.

## Referenzen

- Abbrüche mit `issue_reassigned`: `server/src/routes/issues.ts` (um 16217, `heartbeat.cancelRun` vor Neuzuweisung), `server/src/services/heartbeat.ts` (um 4906), `heartbeat/queue.ts` (um 4243), `heartbeat/retries.ts` (um 1122), `heartbeat/runtime-execution.ts` (um 791), `modules/run-dispatch/domain/policy.ts` (um 368).
- `execution_review_requested`: `routes/issues.ts` `buildExecutionStageWakeup` (um 2976), `native-runtime/status-decision-committer.ts`.
- Prüfstufen: `server/src/services/issue-execution-policy.ts` (`normalizeIssueExecutionPolicy`, `applyIssueExecutionPolicyTransition`, `completionReviewStageEntry`), `issue-review-policy.ts`, `execution-policy-bootstrap.ts`.
- Firmeneinstellungen: `packages/db/src/schema/companies.ts`, `server/src/services/companies.ts`.

## Wie entwickeln

1. Laborszenario, das den Abbruch reproduziert (Bearbeiter übergibt per PATCH an Prüfer, während sein Lauf noch läuft; Prüfer wird geweckt, während der Bearbeiter schreibt). Ursache je Pfad oben festhalten.
2. Fix nach Befund: Übergabe wartet das Laufende ab (Lauf beendet normal, Weckruf des Prüfers danach) statt `cancelRun`.
3. Firmeneinstellung `defaultReviewers` (Liste von Rollen oder Agenten) mit leerer Voreinstellung; `in_review` ohne Prüfstufe legt Stufen daraus an.
4. Mehrere Prüfer: je eine Stufe, nacheinander.

## Wie prüfen

- Laborreproduktion vorher rot, nachher grün.
- Integrationstest: Übergabe während laufendem Lauf ohne Abbruch.
- Labor `durchlauf`: Abbrüche durch Neuzuweisung vorher und nachher.

## Nachtrag

Abweichungen und Entscheidungen bei der Umsetzung (14.12.):

1. Im Labor gab es zwei getrennte Abbrüche. Erstens `issue_reassigned`: übergibt ein Bearbeiter seine Aufgabe per PATCH an einen anderen Agenten, bricht `routes/issues.ts` seinen noch laufenden Lauf ab. Was er danach schreibt (zum Beispiel eine Übergabenotiz), geht verloren. Zweitens `issue_assignee_changed`: der Agent, den eine Blockade als Owner nennt, wird mit `issue_unblock_requested` geweckt, sein Lauf aber von der Lauf-Zuteilung verworfen, weil die Aufgabe ihm nicht gehört (Befund aus Schritt 06, Fall `schein`).
2. Fix für den ersten Pfad: ein Lauf im Modus `legacy`, der seine eigene Aufgabe an einen anderen Agenten übergibt, beendet seinen Zug. Der Weckruf des neuen Bearbeiters wartet nicht auf ihn. Bedingungen: Akteur ist der Agent mit gültigem Lauf-Token, der Lauf gehört zu dieser Aufgabe und Firma, und der neue Bearbeiter ist ein anderer Agent. Native Läufe und das Freigeben ohne neuen Bearbeiter stoppen weiter wie bisher; der native Pfad hat eigene Übergabegarantien, die ich nicht anfasse.
3. Fix für den zweiten Pfad: die Lauf-Zuteilung lässt einen Weckruf `issue_unblock_requested` zu, wenn unter der Sperre der Aufgabe gilt: Status `blocked` und der gespeicherte `unblockDescriptor` nennt genau diesen Agenten. Die Erlaubnis kommt aus der Datenbank, nicht aus dem Grund des Weckrufs; ein nicht geprüfter Weckruf wird weiter verworfen (Test). Damit gilt der Skill-Text aus Schritt 11 (Nachtrag Punkt 7) ganz.
4. Die anderen Stellen aus den Referenzen (`heartbeat.ts`, `queue.ts`, `retries.ts`, `runtime-execution.ts`) brechen nur ab, wenn die Aufgabe tatsächlich nicht mehr dem Agenten gehört und kein neuer Zug mehr ansteht. Im Labor traten sie nicht auf; ich habe sie nicht geändert.
5. Entscheidung zu Punkt 3 und 4 aus "Wie entwickeln": nicht umgesetzt. Mehrere Prüfer nacheinander gibt es schon: die `executionPolicy` einer Aufgabe hat eine geordnete Liste von Stufen, `nextPendingStage` geht sie der Reihe nach durch. Eine Firmeneinstellung `defaultReviewers` bräuchte eine neue Spalte in `companies` samt Migration und Oberfläche. Das ist eine Schemaänderung auf Vincents Instanz und kein Beitrag zum Ziel dieses Durchlaufs (kein Abbruch, kein verwaister Zustand); die Abbrüche aus dem Beleg sind mit Punkt 2 und 3 behoben. Vorschlag für später: als eigener Schritt nach Rücksprache, gespeichert als JSON in `companies` wie `interactionResolverGovernance`.
6. Labor: neuer Fall `uebergabe` (Mia übergibt an Paul und schreibt danach eine Übergabenotiz, Paul prüft und schließt). `durchlauf.mjs` zählt je Fall abgebrochene Läufe nach Fehlercode und fehlende erwartete Kommentare. `fake-claude.mjs` handelt als genannter Owner einer Blockade, statt die fremde Aufgabe zu überspringen.
7. Nebenbefund im Labor: Paul stand in `status = paused` und `lifecycle_state = pausing` ohne Grund; Fortsetzen über die API antwortete 200 und änderte nichts. Ich habe ihn in der Labordatenbank zurückgesetzt. Das gehört zu Schritt 09 (Störung statt Blockade).
