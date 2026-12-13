# 04 Zuständigkeit am Laufende

## Was

Eine reine Funktion `resolveNextActor(facts)` sagt für jede offene Aufgabe, wer als Nächstes handelt, oder dass niemand handelt. Gültig sind: laufender oder eingereihter Lauf, offene Verbindung (Blocker) mit eigenem gültigem Handelnden, Prüfstufe mit konkretem Prüfer, Karte mit Adressat ungleich Bearbeiter, zugestellte Menschenaktion, zurückgestellt mit Verbindung, `done` oder `cancelled`. Beim Laufende prüft Paperclip das in derselben Transaktion. Ohne gültigen Handelnden folgt sofort ein Reparaturzug mit konkretem Grund beim selben Agenten, nach dem zweiten Fehlschlag sofort beim Vorgesetzten, erst danach beim Board. Aktivitätseintrag `issue.next_actor_missing`.

## Beleg

70 Stillstände über 30 Minuten, 63 davon nur durch Eingriffe von außen beendet. Die vorhandene Reparatur (`issue_disposition_repair`) wartet mit Abständen von 0, 1, 2, 4, 8 Minuten, bis zu 5 Versuche, und eskaliert dann direkt ans Board.

## Referenzen

- `server/src/services/waiting-reason.ts` `resolveWaitingReason(facts: WaitingFacts)`, `listWaitingReasons` (M3). Gleiche Fakten, andere Frage: M3 nennt den Grund, 04 den Handelnden. M3 baut danach auf `resolveNextActor` auf.
- `server/src/services/heartbeat/run-completion.ts` `createHeartbeatRunCompletion`, `completeRun`, `setRunStatusIfRunning`, `finalizeIssueCommentPolicy` (`heartbeat/run-lifecycle.ts`), Abhängigkeits-Rückhalt um Zeile 1177 bis 1203.
- `server/src/services/recovery/service.ts` `reconcileDispositionRepair`, `scheduleDispositionRepairAttempt` (Weckgrund `issue_disposition_repair`), `escalateDispositionRepair` (Board, blockiert, `issue.disposition_repair_escalated`). Abstände in `recovery/disposition-repair.ts`.
- `server/src/services/recovery/issue-graph-liveness.ts`: vorhandene Klassifizierung von Pfaden.
- Aktivitäten: `server/src/services/activity-log.ts` `ACTIVITY_ACTION_TO_PLUGIN_EVENT`.

## Wie entwickeln

1. `server/src/services/next-actor.ts` mit `resolveNextActor(facts)`: Ergebnis `{ kind, actorType, actorId, reason }` oder `{ kind: "none", missing: <konkreter Grund> }`. Unit-Tests pro Fall und für die Rangfolge.
2. Fakten-Lader für eine Aufgabe (wiederverwendet aus `listWaitingReasons`), ausführbar mit der Transaktion des Laufendes.
3. Einhängen in `completeRun` nach dem Statuswechsel der Aufgabe: ohne Handelnden `issue.next_actor_missing` protokollieren und `scheduleDispositionRepairAttempt` mit Verzögerung 0 und dem konkreten Grund im Prompt.
4. Eskalationsleiter: zwei Fehlschläge beim Bearbeiter, dann Vorgesetzter (`reportsTo`) als Weckruf mit Auftrag "repariere die Zuständigkeit", erst danach `escalateDispositionRepair` zum Board.
5. M3 nutzt `resolveNextActor` für die Zeile "wer muss etwas tun".

## Wie prüfen

- Unit-Tests der reinen Funktion und der Leiter.
- Integrationstest: Lauf endet mit `in_progress` ohne nächsten Schritt; sofort Reparaturlauf, danach Vorgesetzter.
- Labor `durchlauf`: Totzeit und Eingriffe vorher und nachher.
