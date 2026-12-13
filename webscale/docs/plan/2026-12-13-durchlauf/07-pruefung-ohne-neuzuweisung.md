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
