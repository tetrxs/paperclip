# Prüfungen für ADR 0001 (Belege)

Stand 2026-12-10. Geprüft gegen Paperclip 2026.1207.0 (installierte CLI unter `~/.paperclip/cli/current`, darin `@paperclipai/server` mit `dist/` und `ui-dist/`) und `@paperclipai/plugin-sdk` 2026.1207.0 aus npm. Auf der echten Instanz wurde nichts installiert. Gegen die echte API liefen nur lesende GET-Anfragen mit dem Agent-Token dieses Laufs.

Die Dateinamen in `ui-dist/assets/` enthalten Build-Hashes (zum Beispiel `index-DlZpmlP0.js`). Nach einem Paperclip-Update ändern sie sich. Die Suchbegriffe unten finden die Stellen trotzdem wieder.

## 1. Protokolldatei direkt lesen oder API

### Wie der Host Worker startet

`@paperclipai/server/dist/services/plugin-worker-manager.js`, Funktion `spawnProcess`:

```js
// Security: Do NOT spread process.env into the worker. ...
const workerEnv = { ...options.env, PATH, NODE_PATH, PAPERCLIP_PLUGIN_ID, NODE_ENV, TZ };
const child = fork(options.entrypointPath, [], {
  stdio: ["pipe", "pipe", "pipe", "ipc"], execArgv: options.execArgv ?? [], env: workerEnv, detached: false });
```

Kein Node-Permission-Modell, keine Sandbox, gleicher Betriebssystem-Benutzer wie der Server (`ps`: Server und Worker laufen beide als `agent`). Nur die Umgebung wird reduziert.

### Wo das Protokoll liegt

`dist/services/run-log-store.js`: Basis `RUN_LOG_BASE_PATH` oder `<instanz>/data/run-logs`, Datei wird mit Modus `0o600` angelegt. Alternativ gibt es einen S3-Speicher (`object-run-log-store.js`, `RUN_LOG_S3_PREFIX`).

Gemessen an diesem Lauf (`GET /api/heartbeat-runs/{runId}/log`):

- Antwort: `{ runId, store, logRef, content, nextOffset }`, `store` = `local_file`, `logRef` = `<uuid>/<uuid>/<uuid>.ndjson`
- Datei unter `data/run-logs/<logRef>`: Modus `600`, Eigentümer uid 1001 (`agent`)
- Die ersten 20 000 Byte der Datei waren identisch mit `content` der API (in diesem Ausschnitt stand kein Secret)
- Zeilen: `{ ts, attemptId, stream, chunk, seq }`, `chunk` ist Claude stream-json (`system/init`, `assistant`, `rate_limit_event`, ...)
- Bei `limitBytes=20000` war die letzte Zeile abgeschnitten und nicht parsebar. Der Parser muss Restzeilen puffern und bei `nextOffset` weiterlesen (oder `alignStartToRecord=true` nutzen).

### Was die API zusätzlich tut

`dist/routes/agents.js`, Route `GET /heartbeat-runs/:runId/log`:

```js
const run = await getAccessibleResource(req, res, heartbeat.getRunLogAccess(runId), ...);
if (!(await assertRunTelemetryReadAllowed(req, res, run.companyId))) return;
if (!(await assertRunReadAllowed(req, res, run))) return;
...
res.json(await runRedactions.redactForRun(run.companyId, run.id, result));
```

`redactForRun` (`dist/services/run-secret-redaction.js`) ersetzt die Werte der Secrets, die Paperclip in diesen Lauf injiziert hat, abhängig vom anfragenden Benutzer. In der Datei stehen diese Werte im Klartext.

### Was das SDK dem Worker anbietet

- Kein Client für Läufe oder Laufprotokolle in `PluginContext` (`dist/types.d.ts`, Interface `PluginContext`). `ctx.issues.summaries` liefert nur Laufzusammenfassungen (`PluginIssueRunSummary`: id, status, Zeiten), keinen Inhalt.
- Dateizugriff nur über `local.folders` mit einem vom Betreiber konfigurierten Ordner.
- HTTP nur über `http.outbound`, dann bräuchte der Worker ein eigenes Token (`secrets.read-ref`).

### Test

`tests/probe/worker-log-access.spec.ts` (läuft mit `pnpm test`):

1. Ein Prozess, gestartet wie vom Host (`fork`, gleiche Umgebungsvariablen, keine `execArgv`), liest eine `0600`-Datei desselben Benutzers: **erfolgreich**. Die Umgebung enthält nur `NODE_ENV, NODE_PATH, PAPERCLIP_PLUGIN_ID, PATH, TZ`, also weder API-URL noch Token noch Instanzpfad.
2. `ctx.localFolders.readText` ohne `local.folders`: wirft Capability-Fehler.
3. `ctx.http.fetch` ohne `http.outbound`: wirft Capability-Fehler.
4. Der Worker-Kontext hat keinen Client `runs`, `heartbeatRuns` oder `runLogs`.

Ergebnis: Der Worker **kann** die Datei technisch lesen, **darf** es im Sinne des Plugin-Modells aber nicht: Keine Capability deckt den Zugriff ab, er umgeht Rechteprüfung und Server-Redaktion und funktioniert nicht mit dem S3-Speicher. Entscheidung im ADR: API.

Nebenbefund: Jeder Prozess des Benutzers `agent` (auch jeder Agent-Lauf) kann die rohen Protokolle aller Läufe lesen. Das betrifft nicht das Plugin, ist aber für Sven interessant.

### Läufe pro Aufgabe

`GET /api/issues/{issueId}/runs` liefert ein Array mit `runId, status, agentId, adapterType, startedAt, finishedAt, createdAt, logBytes, usageJson, error, ...`. Das Host-UI nutzt dieselben Endpunkte (`ui-dist`, Suchbegriffe `runsForIssue`, `liveRunsForIssue`, `heartbeat-runs/${e}/log?offset=`), Standard `limitBytes` 256000.

## 2. Kanban als Standard

### Wie das Host-UI die Ansicht speichert

`ui-dist/assets/index-*.js`:

- Standard: `viewMode:"list"` (Suchbegriff `groupBy:"none",viewMode:"list"`).
- Aktueller Schlüssel (Funktion `taskCollectionPreferencesStorageKey`):
  `paperclip:task-collection:v1:${encodeURIComponent(companyId)}:${encodeURIComponent(collectionKey)}`
  mit Umschlag `{ version: 1, companyId, collectionKey, viewState, viewStateSource: "stored" | "default", columns }`.
- Altschlüssel: `${viewStateKey}:${companyId}`, also `paperclip:issues-view:<companyId>` und `paperclip:project-issues-view:<companyId>` (`viewStateKey` steht in `collections-*.js` und `ProjectDetail-*.js`).
- Laden (`loadTaskCollectionPreferences`): gültiger Umschlag gewinnt. Sonst wird der Altschlüssel gelesen, mit `normalizeViewState` auf vollständige Werte ergänzt (`viewMode: t.viewMode==="board" ? "board" : "list"`) und als Umschlag mit `viewStateSource:"stored"` gespeichert.
- Gelesen wird **einmal beim Mounten** der Liste (`ge.current===null&&(ge.current=ESe(Ke))`). Spätere Änderungen im localStorage wirken erst beim nächsten Mounten.

### Was das SDK anbietet

- Slot-Typen (`PLUGIN_UI_SLOT_TYPES`): `page, detailTab, taskDetailView, dashboardWidget, sidebar, routeSidebar, sidebarPanel, projectSidebarItem, globalToolbarButton, appShellOverlay, organizationSwitcher, toolbarButton, contextMenuItem, commentAnnotation, commentContextMenuItem, settingsPage, companySettingsPage`. Keiner setzt eine Standardansicht.
- `IssuesList` (`dist/ui/components.d.ts`): Props `companyId, projectId, filters, viewStateKey, initialSearch, createIssueLabel, searchWithinLoadedIssues`. Kein `viewMode` oder Standardwert.
- `appShellOverlay`: wird im angemeldeten App-Rahmen gemountet (`AppShellEnt...`, `slotTypes:["appShellOverlay"]`), bleibt über Navigation bestehen, wird bei Firmenwechsel neu gemountet, braucht `ui.action.register`.

Ergebnis: **Nicht sauber über einen Slot möglich.** Ein Plugin kann den Wert nur über interne localStorage-Schlüssel des Hosts setzen. Varianten und Empfehlung im ADR.

## 3. detailTab oder taskDetailView, Streams oder Polling

`ui-dist/assets/issue-detail-*.js`:

- `detailTab` mit `entityType:"issue"` wird zu einem eigenen Reiter mit Wert `plugin:${pluginKey}:${slotId}` (Suchbegriff `slotTypes:["detailTab"],entityType:"issue"`). Der Reiter ist per `?tab=plugin:<key>:<slotId>` verlinkbar.
- `taskDetailView` wird inline in der Aufgabe gerendert, zusammen mit anderen Plugins, in einem Rahmen `rounded-lg border border-border p-3` (Suchbegriff `slotTypes:["taskDetailView"]`). Es ist immer sichtbar und hat keinen eigenen Reiter.
- Beide brauchen `ui.detailTab.register`.

Streams (`README` des SDK, Abschnitt `ctx.streams`): Der Worker sendet mit `ctx.streams.emit`, der Host verteilt über einen In-Memory-Bus per SSE an `usePluginStream`. Der Worker bekommt aber nur Lauf-Ereignisse (`agent.run.*`), keine Protokollzeilen, und hat keinen Zugriff auf das Protokoll (siehe 1). Das Host-UI selbst aktualisiert Läufe per Polling (`liveRunsForIssue`, `refetchInterval:3e3`) und liest das Protokoll mit `offset`.
