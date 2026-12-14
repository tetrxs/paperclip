# 05 Ketten sofort prüfen

## Was

Ein Kernmodul prüft bei Statuswechsel, Laufende, beantworteter Karte und pausiertem Agenten nicht nur die Aufgabe selbst, sondern auch alle Aufgaben, die auf sie warten (Blocker-Abhängige, Eltern). Repariert wird nur am Endglied der Kette, damit nicht jedes Glied einen eigenen Reparaturlauf bekommt. `issue_blockers_resolved` feuert bei jedem Weg zu `done`.

## Beleg

Kette WEB-62, WEB-83, WEB-90 stand 5 Stunden. Nur 7 von 70 Stillständen hat Paperclip selbst über `issue_blockers_resolved` beendet.

## Referenzen

- `server/src/services/activity-log.ts` `subscribeCoreDomainEvents`, Ereignisse in `packages/shared/src/constants.ts` `PLUGIN_EVENT_TYPES` (`issue.updated`, `issue.relations.updated`, `agent.run.finished|failed|cancelled`, `agent.status_changed`). Ein Ereignis "Karte beantwortet" fehlt; Kandidat `issue.interaction.resolved`.
- Muster: `server/src/modules/mention-wake/`, Registrierung in `server/src/app.ts` (um Zeile 1037).
- `issue_blockers_resolved`: `server/src/services/issue-dependency-wakeups.ts`; heute vier getrennte Wege: `routes/issues.ts` PATCH (um 17671), Kommentar-Route (um 21213), `native-runtime/status-decision-committer.ts` `commitNativeStatusDecision`, Rückhalt `recovery/service.ts` `reconcileResolvedDependencyWakeBackstop` (nur `blocked`).
- `server/src/services/issues.ts` `listWakeableBlockedDependents`.

## Wie entwickeln

1. Modul `server/src/modules/flow-check/` mit Domain (Kette ablaufen, Endglied bestimmen), Application (Use-Case pro Ereignis), Adapter (Postgres-Leser), Index.
2. Ein Weg für `issue_blockers_resolved`: der Listener auf `issue.updated` mit Zielstatus `done` ruft den vorhandenen Weckruf auf, idempotent über den vorhandenen Schlüssel. Die vier alten Wege bleiben, doppelte Weckrufe verhindert der Idempotenzschlüssel.
3. Ereignis für beantwortete Karten ergänzen, wo es fehlt.
4. Für jede wartende Aufgabe `resolveNextActor` aus 04; fehlt der Handelnde am Endglied, Reparatur nach 04.

## Wie prüfen

- Unit-Tests für das Ablaufen der Kette (Zyklen, Tiefe, Endglied).
- Integrationstest: Blocker wird über jeden Weg `done`, Abhängiger wird genau einmal geweckt.
- Labor `durchlauf`, Fall "Kette": Totzeit vorher und nachher.
