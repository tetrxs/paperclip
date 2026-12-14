# 08 Lange Jobs als Ereignis

## Was

Ein Agent kann einen langen Befehl (Testlauf, Build, Export) als Hintergrundjob an der Aufgabe starten und seinen Lauf beenden. Das Prozessende weckt den Bearbeiter mit Exit-Code und Ausgabe. Ein laufender Job gilt in `resolveNextActor` (04) als gültiger Handelnder. Eine Höchstdauer gibt es nur als Schutz. Serverweit begrenzt eine Grenze die Zahl schwerer Jobs, weitere warten in einer Schlange.

## Beleg

43 Zeitüberschreitungen, alle bei langen Testläufen im Lauf. Agenten bauten sich lange Monitor-Timer als Notbehelf.

## Referenzen

- `server/src/services/workspace-runtime.ts`: Laufzeitdienste (`ensureRuntimeServicesForRun`, `releaseRuntimeServicesForRun`, Tabellen `workspace_runtime_services`, `execution_workspace_runtime_leases`). Für langlebige Dienste gedacht, nicht für einen Job mit Ende.
- `server/src/services/run-process-owner.ts`, `process-loss-diagnostics.ts`.
- Monitor: `monitorNextCheckAt`, `tickDueIssueMonitors`, Regeln in `issue-execution-policy.ts`.
- Zeitgrenze: `packages/adapter-utils/src/execution-target.ts` `resolveAdapterExecutionTargetTimeout`, `runChildProcess` in `packages/adapter-utils/src/server-utils.ts`.

## Wie entwickeln

1. Prüfen, ob `workspace-runtime` einen einmaligen Job tragen kann. Wenn nicht: kleines Modul `server/src/modules/background-jobs/` mit Tabelle `issue_background_jobs` (Befehl, Arbeitsverzeichnis, Status, Exit-Code, Ausgabe-Ende, Start, Ende).
2. API `POST /issues/:id/background-jobs` (nur Bearbeiter, Firmengrenze, Aktivitätseintrag), Prozess im Arbeitsbereich der Aufgabe, Ausgabe in eine Datei.
3. Prozessende: Weckruf `background_job_finished` an den Bearbeiter mit Exit-Code und letzten Zeilen.
4. Grenze und Schlange als Instanzeinstellung; Neustart: laufende Jobs werden als `lost` markiert und wecken.
5. `resolveNextActor` kennt "Job läuft".

## Wie prüfen

- Unit-Tests für Schlange und Zustände.
- Labor `durchlauf`, Fall "20-Minuten-Job" (im Labor verkürzbar): keine Zeitüberschreitung, Weckruf mit Exit-Code, Totzeit 0.
