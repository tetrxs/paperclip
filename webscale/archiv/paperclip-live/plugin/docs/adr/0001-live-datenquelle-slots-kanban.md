# ADR 0001: Live-Plugin: Datenquelle, Slot, Live-Updates, Kanban-Standard, Maskierung

- Status: vorgeschlagen (Review Paula und Sven), ergänzt durch ADR 0003 (Panel im Aufgabenverlauf, Grenzen von K1)
- Datum: 2026-12-10
- Ziel: Paperclip 2026.1207.0, `@paperclipai/plugin-sdk` 2026.1207.0
- Belege: `docs/research/2026-12-10-pruefungen-live.md`, Test `tests/probe/worker-log-access.spec.ts`

## Kontext

Das Plugin "Live" zeigt pro Aufgabe, wie ein Agent arbeitet: Datei-Karten mit Diff, Befehl-Karten mit Ausgabe, Exit-Status und Tests, Zwischentexte, eine Kopfzeile pro Lauf, live aktualisiert. Dazu soll die Aufgabenliste Kanban als Standard zeigen, solange niemand selbst eine Ansicht gewählt hat.

Die Details stehen nur im Laufprotokoll (NDJSON mit `ts, attemptId, stream, chunk, seq`, `chunk` ist Claude stream-json). Plugin-Events gibt es nur auf Lauf-Ebene (`agent.run.started/finished/failed/cancelled`). Die Datenquelle bleibt lesend.

## Entscheidung 1: Protokoll über die API, abgerufen im Plugin-UI

Das Plugin-UI liest Läufe und Protokolle über die Paperclip-API mit der Sitzung der angemeldeten Person:

- `GET /api/issues/{issueId}/runs` für die Läufe einer Aufgabe
- `GET /api/heartbeat-runs/{runId}/log?offset=<n>&limitBytes=256000` für das Protokoll, schrittweise ab `nextOffset`

Der Worker liest keine Protokolle und bekommt dafür keine Capability.

Begründung:

1. **Rechte:** Die API prüft für jede Anfrage, ob genau diese Person den Lauf sehen darf (`assertRunReadAllowed`, `assertRunTelemetryReadAllowed`). Ein Worker hätte eine feste Identität und würde allen dieselben Daten zeigen.
2. **Secrets:** Die API maskiert die in den Lauf injizierten Secrets serverseitig (`redactForRun`). In der Datei stehen sie im Klartext.
3. **Speicher:** Die API funktioniert für `local_file` und S3. Die Datei gibt es nur bei `local_file`.
4. **Capabilities:** Kein zusätzlicher Eintrag nötig. Das Plugin sieht nie mehr, als die Person in Paperclips eigener Laufansicht ohnehin sieht.
5. **Gleiches Muster wie der Host:** Das Host-UI liest dieselben Endpunkte mit `offset` und `limitBytes`.

Der Test belegt: Ein wie vom Host gestarteter Worker **kann** die Datei lesen (keine Sandbox, gleicher Benutzer, Modus 0600). Das ist aber ein Zugriff am Plugin-Modell vorbei, für Sven im Manifest nicht sichtbar und an einen internen Pfad gebunden. Wir nutzen ihn nicht.

Risiko: Dass Plugin-UI die normale API mit der Sitzung aufrufen kann, ist im SDK-README als Eigenschaft beschrieben ("same-origin JavaScript ... can call ordinary Paperclip HTTP APIs with the board session"), aber nicht als formale Schnittstelle. Falls Paperclip Plugin-UI später isoliert, muss der Zugriff umziehen. Deshalb liegt aller API-Zugriff in einem Modul (`src/ui/data/`), das sich austauschen lässt.

### Verworfene Alternativen

| Alternative | Warum nicht |
|---|---|
| Worker liest Datei direkt mit `node:fs` | Keine Capability deckt das ab, also unsichtbar im Review. Keine Rechteprüfung pro Person, keine Server-Redaktion, nur `local_file`, internes Pfadschema. |
| Worker liest über `local.folders` (Betreiber gibt `data/run-logs` frei) | Eine Capability und Konfiguration auf der Instanz. Gleiche Probleme wie oben: Klartext-Secrets, keine Rechte pro Person, nur `local_file`. Zusätzlich bräuchte der Worker Laufdaten für den Pfad (`issues.orchestration.read`). |
| Worker ruft API über `ctx.http` | Braucht `http.outbound` und `secrets.read-ref` plus ein gespeichertes Token. Das Token gälte für alle Betrachter, also mehr Rechte als die einzelne Person hat. |

## Entscheidung 2: Slot `detailTab` für Aufgaben

Manifest-Slot `{ type: "detailTab", id: "live", displayName: "Live", exportName: "LiveTab", entityTypes: ["issue"] }`.

Begründung: `detailTab` erzeugt in der Aufgabe einen eigenen Reiter (`plugin:<key>:live`), verlinkbar per `?tab=`. Das entspricht "neuer Reiter" aus der Anforderung und gibt den Karten die volle Breite. `taskDetailView` wird dagegen immer inline in der Aufgabe gerendert, in einem kleinen Rahmen zusammen mit anderen Plugins. Für einen langen, live wachsenden Verlauf passt das nicht und es würde jede Aufgabe verlängern. Beide brauchen dieselbe Capability `ui.detailTab.register`, der Unterschied liegt nur in der Darstellung.

Später möglich (nicht V1): derselbe Reiter zusätzlich für `entityTypes: ["run"]` auf der Laufseite.

## Entscheidung 3: Live-Updates per Polling

Das UI fragt nach, solange ein Lauf der Aufgabe aktiv ist:

- Läufe: `GET /api/issues/{issueId}/runs` alle 5 s, solange ein Lauf `queued` oder `running` ist, sonst nur beim Öffnen des Reiters.
- Protokoll des aktiven Laufs: alle 2 s ab `nextOffset`, nur der neue Teil. Restzeilen ohne Zeilenende werden gepuffert.
- Pause, wenn der Tab im Browser verborgen ist (`document.visibilityState`). Bei Fehlern wachsender Abstand bis 30 s.
- Abgeschlossene Läufe werden einmal geladen und nicht mehr abgefragt.

Begründung: `usePluginStream` und `ctx.streams` liefern nur, was der Worker sendet. Der Worker hat aber keinen Zugriff auf das Protokoll (Entscheidung 1) und bekommt nur Lauf-Ereignisse, keine Zeilen. Streams würden also nur "Lauf hat begonnen/endet" melden, brauchten dafür `events.subscribe` und änderten nichts daran, dass das Protokoll gepollt werden muss. Das Host-UI arbeitet selbst mit Polling (3 s für Live-Läufe). Polling mit `offset` überträgt nur neue Bytes.

Verworfen: Streams für Start und Ende eines Laufs als Auslöser. Möglich als spätere Optimierung, wenn das Lauf-Polling messbar Last erzeugt. Kostet dann `events.subscribe`.

## Entscheidung 4: Kanban als Standard: kein sauberer Slot, Empfehlung

**Prüfergebnis:** Kein Slot und keine SDK-Komponente setzt die Standardansicht. Das Host-UI speichert die Wahl intern im localStorage:

- aktuell `paperclip:task-collection:v1:<companyId>:<collectionKey>` (versionierter Umschlag mit `viewState` und `columns`)
- Altschlüssel `paperclip:issues-view:<companyId>` und `paperclip:project-issues-view:<companyId>`, wird beim Laden in den Umschlag migriert
- Standard `viewMode: "list"`, gelesen einmal beim Mounten der Liste

Ein Plugin kann Kanban also nur setzen, indem es interne Schlüssel des Hosts beschreibt.

### Varianten

| Variante | Bewertung |
|---|---|
| **K1:** Slot `appShellOverlay` schreibt `{"viewMode":"board"}` in den Altschlüssel, nur wenn weder Umschlag noch Altschlüssel existieren | Funktioniert mit dem heutigen Code: Der Host ergänzt fehlende Werte, migriert in den Umschlag und behält danach jede eigene Wahl. Schreibt nur einen Wert, keine Spalten. Fällt der Altschlüssel in einer späteren Version weg, passiert einfach nichts. Nachteile: interner Schlüssel ohne Zusage, eine zusätzliche Capability (`ui.action.register`), beim allerersten Aufruf direkt auf der Aufgabenliste kann die Liste vor dem Overlay mounten und erst beim nächsten Aufruf Kanban zeigen. localStorage gilt pro Browser, nicht pro Person. |
| K2: Umschlag `v1` direkt schreiben | Muss vollständige `columns` und `viewState` des Hosts kennen. Bricht bei jeder Änderung am Umschlag. Verworfen. |
| K3: Funktionswunsch an Paperclip: Standardansicht als Firmen- oder Instanzeinstellung | Einzige wirklich saubere Lösung. Zeitpunkt nicht in unserer Hand. |
| K4: Nichts tun | Die Wahl bleibt nach einem Klick pro Firma und Browser ohnehin gespeichert. Erfüllt die Anforderung nicht. |
| K5: Eigene Seite mit `IssuesList` | `IssuesList` hat keinen Parameter für die Ansicht. Ändert den Standard der echten Liste nicht. Verworfen. |

### Empfehlung

K3 als Funktionswunsch an Paperclip stellen und bis dahin K1 als eigenen, kleinen Schritt bauen, getrennt vom Reiter "Live", mit diesen Regeln:

- Schreiben nur, wenn für die Firma weder der Umschlag noch der Altschlüssel existiert (für `paperclip:issues-view` und `paperclip:project-issues-view` getrennt geprüft).
- Nie überschreiben, nie löschen, nur `{"viewMode":"board"}`.
- Fehler beim Zugriff auf localStorage werden still ignoriert.
- Sobald K3 verfügbar ist, wird K1 entfernt.

**Entschieden (2026-12-11, Vincent):** K1 wird gebaut. Wirkung und Grenzen: ADR 0003, Entscheidung 3.

## Capabilities

| Capability | Wofür | Status |
|---|---|---|
| `ui.detailTab.register` | Reiter "Live" | V1, gesetzt |
| `ui.action.register` | nur für K1 (`appShellOverlay`) | gesetzt (Freigabe Vincent 2026-12-11) |

Bewusst nicht angefordert: `events.subscribe`, `plugin.state.read/write`, `issues.read`, `agents.read`, `http.outbound`, `secrets.read-ref`, `local.folders`, `api.routes.register`. Das Plugin speichert nichts und schreibt nichts.

Hinweis für das Review: Capabilities begrenzen nur Host-APIs des Workers. Plugin-UI ist im heutigen Paperclip vertrauenswürdiger Code im selben Origin (siehe SDK-README, "Current deployment caveats"). Die API-Abrufe aus Entscheidung 1 tauchen deshalb in keiner Capability auf. Wir dokumentieren sie im Manifest-Kommentar und in der README, damit das Review sie sieht.

## Maskierung von Secrets

Zwei Stufen, beide vor jeder Anzeige:

1. **Server:** Die API maskiert die in den Lauf injizierten Secrets (`redactForRun`). Darauf verlassen wir uns, aber nicht allein.
2. **Plugin:** Ein reines Modul `src/ui/model/mask.ts` maskiert jeden Text, bevor er den Parser verlässt. Kein ungefilterter Text gelangt in React-State, in die Zwischenablage oder in Logs.

Regeln der zweiten Stufe:

- Bekannte Token-Formate: `ghp_`, `gho_`, `ghu_`, `ghs_`, `ghr_`, `github_pat_`, `glpat-`, `npm_`, `sk-` (auch `sk-ant-`), `xox[abprs]-`, `AKIA`/`ASIA` plus 16 Zeichen, JWT (`eyJ...` drei Teile).
- Schlüssel-Wert-Paare, deren Name `secret`, `token`, `password`, `passwd`, `pwd`, `api_key`/`apikey`, `private_key`, `access_key`, `auth`, `credential`, `cookie` oder `session` enthält, in den Formen `NAME=wert`, `NAME: wert`, `"name": "wert"`, `--name wert`/`--name=wert`.
- HTTP-Kopfzeilen `Authorization: Bearer|Basic|Token ...`, `Cookie:`, `Set-Cookie:`, auch in `curl -H`.
- Zugangsdaten in URLs: `scheme://user:pass@host` wird zu `scheme://user:••••@host`.
- PEM-Blöcke `-----BEGIN ... PRIVATE KEY-----` bis `END` komplett.
- Ausgabe von `env`, `printenv`, `export -p`, `set` ohne Argumente: alle Werte maskiert.
- Sensible Dateien (`.env`, `.env.*` außer `.env.example`, `*.pem`, `*.key`, `id_rsa*`, `id_ed25519*`, `.npmrc`, `.netrc`, `credentials*`, `*.p12`): Diff und Inhalt werden nicht gezeigt, nur Pfad und Hinweis "Inhalt verborgen".
- Ersetzung durch `••••`. Bei bekannten Präfixen bleibt nur das Präfix sichtbar (`ghp_••••`), nie Anfangs- oder Endzeichen des Werts.
- Fail-closed: Wirft die Maskierung, wird der betroffene Eintrag nicht angezeigt.

Tests: Fixtures mit erfundenen Secrets an allen oben genannten Stellen. Ein Leck-Test serialisiert die gesamte Parser-Ausgabe und prüft, dass keiner der Fixture-Werte darin vorkommt. Echte Beispielprotokolle werden vor dem Einchecken maskiert und von Sven geprüft.

Grenze: Muster finden nicht jedes Secret (zum Beispiel ein Passwort als freier Text). Das Plugin zeigt aber nichts, was die Person nicht schon in Paperclips eigener Laufansicht sieht. Die zweite Stufe senkt das Risiko beim Zeigen und Teilen von Bildschirmen.

## Folgen

- V1 kommt mit einer Capability aus. Der Worker bleibt praktisch leer.
- Parser, Maskierung und Diff sind reine Module und ohne Paperclip testbar.
- Abhängigkeit von zwei nicht formal zugesagten Eigenschaften: API-Zugriff aus Plugin-UI (Entscheidung 1) und, nur mit K1, interne localStorage-Schlüssel (Entscheidung 4). Beide sind in je einem Modul gekapselt.
- Andere Adapter (Codex, Gemini usw.) schreiben andere Formate. V1 unterstützt nur Claude stream-json und zeigt sonst einen Hinweis.
