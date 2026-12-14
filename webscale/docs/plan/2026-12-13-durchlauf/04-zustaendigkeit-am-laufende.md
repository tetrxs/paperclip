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

## Nachtrag (Umsetzung, 13.12.2026)

Abweichungen vom Plan, jeweils mit Begründung:

1. **Kein neuer Haken in `completeRun`.** Paperclip prüft am Laufende schon heute, ob die Aufgabe einen Weg nach vorn hat: `reconcileLegacyContinuation` ruft `reconcileDispositionRepair`. Ein zweiter Prüfer daneben hätte zwei Reparaturen für denselben Stillstand ausgelöst. Schritt 04 schärft deshalb diesen vorhandenen Weg. Die Prüfung läuft wie bisher direkt nach dem Laufende, nicht in derselben Transaktion; sie liest den Zustand unter den vorhandenen Sperren neu.
2. **Ergebnisform.** `resolveNextActor` liefert `{ ok: true, via }` oder `{ ok: false, reason }`. Wer genau handelt, steht in den Fakten (Lauf, Karte, Blocker); gebraucht wird hier nur, ob es jemanden gibt und welche Lücke sonst besteht. Gründe: `run_ended_without_next_step`, `card_waits_on_assignee`, `no_owner`, `owner_unreachable`.
3. **Zweiter Versuch ohne Wartezeit, aber auf dem geplanten Pfad.** Der zweite Versuch beim Bearbeiter bleibt ein `scheduled_retry`, weil dessen Freigabe Genehmigung, Budget, Pause und Neuzuweisung noch einmal prüft (15 bestehende Tests sichern genau das). Er ist sofort fällig und wird über die Benachrichtigung `notifyScheduledRetryDispatch` befördert, nicht über einen Takt.
4. **Karte ohne Adressat zählt als Handelnder.** Seit Schritt 03 hat jede Karte eines Agenten einen Adressaten, wenn Paperclip einen findet. Bleibt sie ohne, beantwortet das Board sie in der Oberfläche. Nur eine Karte an den Bearbeiter selbst zählt nicht mehr als Weg nach vorn.
5. **Vorgesetzter über den vorhandenen Weckgrund `source_scoped_recovery_action`.** Die Laufzuteilung lässt einen fremden Agenten nur an die Aufgabe, solange er Eigentümer einer aktiven Wiederherstellungsaktion ist. Schritt 04 trägt den Vorgesetzten deshalb als Eigentümer der Reparaturaktion ein und weckt ihn mit diesem Grund. Sein Auftrag steht im Prompt unter "## Task without next actor" (neu in `packages/adapter-utils`). Endet sein Lauf, prüft `reconcileNextActorRepair` (neu, für alle Laufarten): gibt es jetzt einen Handelnden, ist die Reparatur erledigt; sonst geht die Aufgabe mit dem konkreten Grund ans Board.
6. **Board-Notiz ohne Agentenlink.** Ein Link `agent://` in der Notiz ist eine Erwähnung und hätte den Vorgesetzten ein zweites Mal geweckt. Die Notiz nennt ihn deshalb nur beim Namen.
7. **Nicht geändert:** der Weg für Läufe mit `runtimeMode = native` (`handleRunLivenessContinuation`) und die Abstände 0, 1, 2, 4, 8 Minuten des nicht-legacy Pfads, der nur aus dem Kehrlauf erreicht wird. Ein Bearbeiter, der nicht weckbar ist, bleibt im legacy Pfad wie bisher unbehandelt; das gehört zu Schritt 05 und 09. Die Anbindung an M3 (`resolveWaitingReason`) folgt später.
8. **Labor:** neuer Fall `stillstand` in `webscale/lab/durchlauf.mjs` und neuer Haken `onRepair` im Fake-Agenten, der auf den Prompt-Abschnitt reagiert.
