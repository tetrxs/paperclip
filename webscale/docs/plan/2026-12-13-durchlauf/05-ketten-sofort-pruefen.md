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

## Nachtrag (Umsetzung, 13.12.2026)

Abweichungen vom Plan, jeweils mit Begründung:

1. **Kein eigener Weg für `issue_blockers_resolved`.** Beim Lesen zeigte sich: der Weckruf an wartende Abhängige läuft heute schon über alle Wege zu `done` (Route PATCH, Kommentar-Route, nativer Committer, Rückhalt am Laufende), mit demselben Idempotenzschlüssel. Im Labor wurde der Abhängige jedes Mal sofort geweckt. Ein fünfter Weg hätte nichts geändert. Der Integrationstest "über jeden Weg genau einmal" entfällt deshalb; die vorhandenen Tests von `issue-dependency-wakeups` decken ihn.
2. **Kein Ereignis für beantwortete Karten.** Im Labor gibt es dafür keinen Stillstand; Karten werden von Schritt 03 und 04 behandelt. Bleibt offen, bis eine Messung einen Fall zeigt.
3. **Die eigentliche Lücke war das Endglied mit unerreichbarem Besitzer.** Paperclip erkennt einen pausierten Besitzer schon heute sofort (`stranded_assigned_issue`), setzt die Aufgabe auf `blocked` und übergibt sie dem Board. Alle Wartenden bekommen 15 bis 30 Sekunden später einen Weckruf "## Stalled dependency" und können nichts tun. Es fehlte ein Handelnder im Team vor dem Board. Schritt 05 schließt diese Lücke mit derselben Leiter wie 04: der Vorgesetzte des Besitzers bekommt den Auftrag, erst danach bleibt es beim Board.
4. **Modul `server/src/modules/flow-check/`.** Domain `findEndLinks` (Kette über offene Blocker bis zum Endglied, zyklenfest, Tiefe 20), Use-Cases für "Glied blockiert" und "Agentenstatus geändert", Postgres-Leser für die Kette, Index mit `onDomainEvent`. Der Listener hängt in `app.ts` wie mention-wake.
5. **Auslöser.** (a) `issue.updated` vom System mit Status `blocked`: genau der Moment, in dem die Recovery die Lücke feststellt. (b) `agent.status_changed`: die Aktivitäten `agent.paused`, `agent.resumed` und `agent.terminated` waren nicht auf dieses vorhandene Plugin-Ereignis abgebildet; jetzt sind sie es. Die Reparatur liest selbst, ob der Besitzer erreichbar ist; deshalb reicht jede Statusänderung als Anlass.
6. **Reparatur nur, wenn jemand wartet.** `repairChainEndLink` (Recovery, über `heartbeatService` erreichbar) greift nur bei offener Aufgabe mit Agent als Besitzer, Besitzer nicht erreichbar (pausiert, beendet, Budget), und mindestens einem offenen Abhängigen oder offenen Elternteil. Ohne Wartende bleibt alles beim bisherigen Weg. Ein zweites Ereignis für dieselbe Lücke weckt den Vorgesetzten nicht noch einmal (`already_with_manager`). Ohne Vorgesetzten bleibt die Board-Eskalation.
7. **Kein Takt.** Alles hängt an Ereignissen; keine Prüfung nach X Minuten.
8. **Labor:** neuer Fall `pause` (Paul pausiert, Mia wartet auf ihn, Lena ist Pauls Vorgesetzte). Der Fake-Agent wartet weiter, wenn sein Prompt "## Stalled dependency" enthält, statt seine Schritte zu verbrauchen. Die ersten beiden Ausgangsmessungen liefen noch mit dem alten Fake und sind ungültig; gemessen wurde neu.
