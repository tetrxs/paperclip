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

## Nachtrag

Abweichungen und Entscheidungen bei der Umsetzung (14.12.):

1. `workspace-runtime` trägt keinen einmaligen Job: Laufzeitdienste sind für langlebige Server mit Port gedacht und speichern keinen Exit-Code, und die bestehenden Arbeitsbereichsbefehle (`runWorkspaceJobForControl`) laufen synchron in der Anfrage. Deshalb ein eigenes Modul `server/src/modules/background-jobs/` mit Tabelle `issue_background_jobs` (Migration `0519`). Wiederverwendet sind die Shell (`resolveShell`), die bereinigte Umgebung ohne `PAPERCLIP_*` und die Ausgabedatei der Laufzeitdienste (`openLocalServiceLogFile`).
2. API: `POST /api/issues/:id/background-jobs` (`command`, optional `timeoutSec`) und `GET` dazu. Starten darf nur der Agent, dem die Aufgabe gehört, mit dem Recht `runtime:manage`, nicht das Board: ein Mensch braucht keinen Hintergrundjob, und ein Board-Konto soll keine Befehle auf dem Server starten. Der Job läuft im lokalen Arbeitsbereich der Aufgabe (`execution_workspaces.cwd`). Ohne Arbeitsbereich oder bei einem entfernten Arbeitsbereich antwortet die API mit 422, damit nichts auf dem falschen Rechner läuft.
3. Prozess: eigene Prozessgruppe, Ausgabe in eine Datei. Die Höchstdauer (Standard 4 Stunden, höchstens 24) beendet die ganze Gruppe. Das Ende weckt den Bearbeiter, der zu diesem Zeitpunkt zuständig ist, nicht zwingend den Starter, mit `background_job_finished` und `contextSnapshot.backgroundJob` (Befehl, Status, Exit-Code, letzte 40 Zeilen). Der Prompt bekommt den Abschnitt "Background job finished". Ist die Aufgabe dann schon geschlossen, weckt das Ende niemanden.
4. Grenze und Schlange: höchstens 2 laufende Jobs je Server, einstellbar über die Umgebungsvariable `PAPERCLIP_MAX_BACKGROUND_JOBS`, weitere warten in Reihenfolge. Eine Instanzeinstellung in der Oberfläche habe ich nicht gebaut; die Grenze ist eine Betriebsfrage und gehört zur Serverkonfiguration.
5. Neustart: laufende Jobs enden als `lost` und wecken den Bearbeiter mit dem Hinweis, den Befehl neu zu starten. Den alten Prozess übernimmt Paperclip nicht; sein Exit-Code wäre nach einem Neustart nicht mehr lesbar.
6. `resolveNextActor` kennt "Job läuft" (`background_job`), ebenso die Reparatur am Laufende (`disposition-repair`). Der Weckgrund steht in der Liste, die bei einem laufenden Lauf einen Folgelauf erzwingt, damit das Ergebnis nicht verschluckt wird.
7. Der Paperclip-Skill hat einen Abschnitt "Long commands: start a background job and end your run". Das Fähigkeitsinventar des Runners ist wie in Schritt 11 neu gebaut (179 auf 180).
8. Die nativen Läufe (`paperclip_finish` mit `continuation.kind`) kennen noch keine eigene Art für Jobs. Ein nativer Agent beendet seinen Zug mit `yielded`; der Job zählt trotzdem als nächster Handelnder. Eine eigene Fortsetzungsart wäre ein Schritt im Runner und ist hier nicht nötig.
9. Labor: Fall `langjob`. Emil darf für diesen Fall nur 10 s laufen, der Testlauf dauert 20 s. Der Fake-Agent startet den Befehl als Hintergrundjob, wenn Paperclip das anbietet (sonst 404), und führt ihn sonst wie heute im eigenen Lauf aus. `durchlauf.mjs` zählt Läufe mit Zeitüberschreitung und wertet einen offenen Job als lebendig.
