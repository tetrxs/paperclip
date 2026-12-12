# Labor

Eine eigene Paperclip-Instanz nur zum Messen. Sie läuft aus diesem Checkout, mit eigenem `PAPERCLIP_HOME`, eigenem Port und eingebetteter Datenbank im Modus `local_trusted`. Die echte Instanz wird nie berührt.

## Ein Befehl

```bash
webscale/lab/lab.sh up          # frische Instanz, Server starten, Testfirma anlegen
webscale/lab/lab.sh up --real   # zusätzlich zwei echte Claude-Agenten (kosten Geld)
webscale/lab/lab.sh status      # läuft es, welche IDs
webscale/lab/lab.sh stop
webscale/lab/lab.sh start       # vorhandene Laborinstanz wieder starten
webscale/lab/lab.sh logs        # Serverprotokoll mitlesen
```

Danach: Oberfläche unter `http://127.0.0.1:3199`, IDs in `/home/lab/.paperclip-lab/lab.json`.

## Was das Skript tut

- Läuft als Benutzer `lab`, weil die eingebettete PostgreSQL nicht als root startet. Wird es als root aufgerufen, legt es den Benutzer an und wechselt selbst.
- Nutzt Node 24 aus `/opt/node24/bin` (Paperclip verlangt mindestens 24.11), sonst `LAB_NODE_DIR`.
- Daten unter `LAB_HOME` (Standard `/home/lab/.paperclip-lab`): Instanz `lab`, Datenbank auf Port 54329, Server auf `LAB_PORT` (Standard 3199).
- `up` löscht `LAB_HOME` und fängt bei null an. `start` und `stop` behalten die Daten.
- Die Oberfläche läuft über den Vite-Entwicklungsserver: UI-Änderungen im Checkout erscheinen sofort, Serveränderungen brauchen `stop` und `start`.

## Testfirma

"Labor GmbH" mit einer Struktur wie bei uns:

| Agent | Rolle | Aufgabe |
|---|---|---|
| Lena | Leitung (ceo) | teilt Arbeit auf, schließt ab |
| Mia | Social Media | Posts, Entwürfe |
| Paul | Prüfung | prüft vor dem Rausgehen |
| Emil | Technik | Code, Tests |
| Sara | Verwaltung | Mail, Rechnungen, Dokumente |

Alle vier berichten an Lena. Zeitgesteuerte Heartbeats sind aus: Agenten laufen nur, wenn Paperclip sie weckt (Zuweisung, Kommentar, Freigabe). So sind Abläufe reproduzierbar.

## Zwei Arten von Agenten

**Geskriptet** (Standard): `fake-claude.mjs` ersetzt die Claude-CLI. Er spricht dasselbe Protokoll (stream-json), ruft die echte Paperclip-API mit dem Lauf-Token auf und meldet Tokens und Kosten wie Claude. Was er tut, steht in der Aufgabenbeschreibung als eine Zeile `lab: {...}` (Aufbau im Kopf der Datei). Ohne Zeile erledigt er eine kleine Standardarbeit. Kostet nichts und läuft jedes Mal gleich: für Abläufe, Zählungen, Screenshots.

**Echt** (`up --real`): Clara und Ben mit der richtigen Claude-CLI (`LAB_REAL_CLAUDE`, Modell `LAB_REAL_MODEL`, Standard Haiku). Für Fragen der Qualität. Kostet Geld, deshalb nur gezielt.

## Messen

```bash
node webscale/lab/measure.mjs einfach  --count 10 --label vorher
node webscale/lab/measure.mjs pruefung --count 10 --label vorher
node webscale/lab/measure.mjs leitung  --count 5  --label vorher
node webscale/lab/measure.mjs freigabe --count 5  --label vorher
node webscale/lab/measure.mjs mix      --count 12 --label vorher
```

Das Skript legt die Aufgaben an, erteilt Freigaben wie ein Mensch und wartet, bis alles fertig ist oder die Zeit (`--timeout`, Sekunden) abläuft. Gemessen wird nur über Paperclips eigene Daten (Datenbank der Laborinstanz):

| Zahl | Bedeutung |
|---|---|
| `done` | Aufgaben, die ohne Eingriff fertig wurden |
| `subtasksDone` | Teilaufgaben, die fertig wurden |
| `stuck` | was hängen blieb, mit Status |
| `medianSecondsToDone`, `maxSecondsToDone` | Zeit von Anlage bis "erledigt" |
| `runs`, `runsPerTask`, `failedRuns` | Läufe insgesamt und je Aufgabe |
| `duplicateConcurrentRuns` | gleichzeitige doppelte Läufe desselben Agenten an derselben Aufgabe |
| `wakeups` | Weckrufe nach Status (z. B. `skipped`, `coalesced`, `failed`) |
| `tokens`, `costUsd`, `costUsdPerTask` | aus `cost_events` |

Ergebnisse liegen als JSON in `$LAB_HOME/results/`. Für Messberichte gilt das Muster aus `webscale/docs/laborbericht-2026-12-10.md`: mehrere Durchläufe, Ausreißer und Fehlschläge nennen.

## Oberfläche ansehen

`labrun webscale/lab/board.mjs --hold 300` legt ein festes Board an: drei Aufgaben mit laufendem Lauf (Mia, Emil, Sara, je so lange wie `--hold` Sekunden), drei erledigte, zwei offene ohne Zuständigen. Die Titel tragen eine Kennung, damit Paperclip sie nicht als Duplikate zusammenlegt.

`labrun webscale/lab/shoot.mjs <ordner> board=/LAB/issues chat=/LAB/issues/LAB-1` macht Screenshots hell und dunkel, Desktop (1440x900) und schmal (390x844), mit doppelter Pixeldichte. Ausgabe als JSON: Datei, Konsolenfehler und Zahl der API-Anfragen pro Bild. `--only desktop` beschränkt auf eine Breite, `--wait 2500` ist die Wartezeit nach dem Laden, `--scroll '<css>'` scrollt vor dem Bild zu einem Element.

`labrun` und `labsql` sind kleine Hilfen außerhalb des Repos (`/usr/local/bin`), die Befehle als Benutzer `lab` mit Node 24 ausführen. Ohne sie: `runuser -u lab -- env PATH=/opt/node24/bin:$PATH node <skript>`.

`labrun webscale/lab/livecheck.mjs --watch 30 --until-idle 150` beobachtet das Board, während `board.mjs` Läufe hält: Karten mit Live-Punkt und Schritt, laufende Läufe laut Server, Anfragen beim Laden und während der Beobachtung, und ob die Markierungen nach Laufende verschwinden.

## Szenarien

| Name | Ablauf |
|---|---|
| `einfach` | Mia liest, ruft ein Connector-Werkzeug und einen Testbefehl auf, schließt ab |
| `pruefung` | Mia arbeitet und gibt an Paul ab, Paul prüft und schließt ab |
| `leitung` | Lena legt drei Teilaufgaben für Mia, Emil und Sara an und schließt, sobald alle fertig sind |
| `freigabe` | Mia bittet um Freigabe, ein Mensch gibt frei, Mia veröffentlicht |
| `mix` | alle vier abwechselnd |
| `ergebnisse` | Social-Media-Aufgabe (Mia: Dokumente, Bilder, Vorschau-Link) und Code-Aufgabe (Emil: Pull Request) im Wechsel |
| `blockiert` | Sara kommt nicht weiter und setzt die Aufgabe mit Grund auf blockiert |
| `absturz` | Emils Lauf bricht mit Fehler ab, Paperclip wiederholt ihn |
| `meldungen` | `einfach`, `freigabe`, `blockiert`, `absturz` abwechselnd (für K7) |
| `chips` | Paul ruft Tests (grün und rot), HTTP mit 404, einen Build und drei Verbindungen auf (ändernd, scheiternd, nur lesend) |

## costcheck.mjs

`labrun /home/lab/costcheck.mjs [--task LAB-89]` (Kopie nach /home/lab wie bei den anderen Skripten): öffnet das Board unter Tasks, vergleicht jeden Kostenbetrag auf einer Karte mit `/api/issues/:id/cost-summary` und zählt Anfragen. Mit `--task` öffnet es danach die Aufgabe und sammelt die Dollarbeträge im Chat. Ausgabe als JSON.

## outcomecheck.mjs

`labrun /home/lab/outcomecheck.mjs` (Kopie nach /home/lab): öffnet das Board unter Tasks und prüft jede Karte gegen die Einzelrouten für Dokumente, Anhänge und Arbeitsergebnisse. Zählt Karten mit Ergebnissen, Karten mit Bilanz, Abweichungen und Anfragen. Daten dafür: `measure.mjs ergebnisse` (Social-Media- und Code-Aufgaben im Wechsel).

## chipcheck.mjs

`labrun /home/lab/chipcheck.mjs --task LAB-102 [--theme dark] [--width 420] [--shot pfad.png]` (Kopie nach /home/lab): öffnet die Aufgabe und zählt Ergebnis-Chips beim Laden, nach einem Klick („More run output“) und nach zwei Klicks („Activity“), dazu Anfragen und Konsolenfehler. Daten dafür: `measure.mjs chips`.

## approvalcheck.mjs

`labrun /home/lab/approvalcheck.mjs --task LAB-104 [--approve] [--theme dark] [--width 420] [--shot prefix]` (Kopie nach /home/lab): prüft jede Karte unter Tasks gegen die offenen Freigaben der API, liest die Seitenleiste, öffnet die Aufgabe und zählt die Klicks bis zur Freigabe. Mit `--approve` gibt es die Freigabe der Aufgabe frei und misst, wann das Banner verschwindet. Daten dafür: `measure.mjs freigabe --hold-approvals` (niemand gibt frei, das Skript endet, sobald alle Aufgaben warten).

## waiting.mjs und waitcheck.mjs (M3)

`labrun webscale/lab/waiting.mjs [--settle 90]` legt je Ursache eine wartende Aufgabe an (Freigabe, Frage, Teilaufgabe, blockiert mit Grund, Absturz, niemand zugewiesen, blockiert durch Aufgabe, Agent pausiert) und schreibt die Ground Truth nach `$LAB_HOME/results/waiting-<tag>.json`. Achtung: Paul bleibt danach pausiert (`POST /api/agents/<id>/resume`).
`labrun /home/lab/waitcheck.mjs --truth <datei> [--theme dark] [--width 390] [--shot prefix]` (Kopie nach /home/lab) prüft Karte und Aufgabenseite gegen die Ground Truth und gibt `cardNamed`, `pageNamed`, `boardRequests` und Konsolenfehler aus.

## controlroomcheck.mjs (M1)

`labrun /home/lab/controlroomcheck.mjs --mode before|after [--theme dark] [--width 390] [--fullscreen] [--watch 120] [--shot prefix]` (Kopie nach /home/lab): vergleicht Status, Aufgabe, Kosten heute und Freigaben jedes Agenten mit der API, vorher über die vier alten Seiten, nachher über den Leitstand. `--watch` zählt Anfragen pro Minute und Ampelwechsel. Daten dafür: `board.mjs --hold 300`.

## timeline-truth.mjs und timelinecheck.mjs (M2)

`labrun webscale/lab/timeline-truth.mjs LAB-173:pruefung LAB-185:blockiert …` schreibt die Wahrheit aus der Datenbank (Läufe, Prüf- und Blockiert-Zeit) nach `$LAB_HOME/results/timeline-truth-<tag>.json`. `labrun /home/lab/timelinecheck.mjs --truth <datei> [--expand] [--theme dark] [--width 390] [--shot prefix]` (Kopie nach /home/lab) vergleicht die Zeitleiste jeder Aufgabe damit.

## Discord im Labor (K7)

- `labrun webscale/lab/fake-discord.mjs [--status 403]` startet ein nachgebautes Discord auf Port 3299. Jede DM landet als Zeile in `~/.paperclip-lab/discord-dms.jsonl`. `lab.sh` lenkt den Server per `PAPERCLIP_DISCORD_API_URL` dorthin, nichts geht an das echte Discord.
- `labrun webscale/lab/discord-link.mjs [--status paused] [--unlink]` gibt der Laborfirma einen Bot und verknüpft das Board-Konto mit einem Discord-Konto. Ein zweiter Aufruf ändert nichts.
- Schalter setzen: `PUT /api/companies/:id/notification-preferences/me` mit z. B. `{"issue_done": false}`. Aus Node aufrufen, curl wird von local_trusted abgewiesen.

## Neue Schritte der geskripteten Agenten

`{"document": {...}}`, `{"attachment": {...}}`, `{"workProduct": {...}}`, `{"fail": "Fehlertext"}` (Lauf bricht mit Exit 1 ab), `{"status": "blocked", "unblock": "Grund"}`, `{"ask": "Frage"}` (Frage an einen Menschen als Bestätigungsanfrage), siehe Kopf von `fake-claude.mjs`.

## Rechte

Server und Tests laufen als `lab`. Nach einem Typecheck oder Build als root gehören `packages/*/dist` und `*/node_modules/.cache` root, dann scheitert der Serverstart mit EACCES. Abhilfe: `chown -R lab` auf diese Ordner.

## mediacheck.mjs (M4)

`labrun /home/lab/mediacheck.mjs --task LAB-190 [--theme dark] [--width 420] [--shot prefix]` (Kopie nach /home/lab): zählt, welche Anhänge der Aufgabe im Chat ohne Klick zu sehen sind (Bild, Videoplayer, PDF-Vorschau), die Klicks bis zum Vergleich zweier Fassungen, ob der Vergleichsregler auf die Tastatur reagiert, Ladezeit, Bytes der Anhänge, Anfragen und Konsolenfehler. Nutzt den neuen Headless-Modus (`channel: "chromium"`) wegen des PDF-Betrachters. Daten dafür: `measure.mjs medien` (echte Dateien aus `fixtures/`).

## resultcardcheck.mjs (M5)

`labrun /home/lab/resultcardcheck.mjs --task LAB-200 [--act merge] [--label Merge] [--note "Text"] [--idle 65] [--theme dark] [--width 390] [--shot prefix]` (Kopie nach /home/lab): liest die Knöpfe unter der Ergebnis-Karte. Mit `--act` klickt es die Aktion und "Confirm", zählt die Klicks und misst die Zeit, bis die Karte das Ergebnis zeigt (`data-last-action`). Mit `--idle` zählt es die Anfragen, während die Seite ruht. Erfasst Konsolenfehler und Screenshots (Karte, Bestätigen, läuft, Ergebnis). Daten dafür: `measure.mjs aktionen` (Szenarien `pr`, `prrot`, `beitrag`). Im geskripteten Agenten beschreibt `onAction` die Schritte für eine Ergebnis-Aktion, `reportAction` meldet das Ergebnis zurück.

## drainrestart.mjs (G1 Stufe A)

`labrun webscale/lab/drainrestart.mjs start|check|release`: Wartungsmodus an und drei Aufgaben zurückhalten, nach einem Neustart prüfen, ob er noch gilt, dann aufheben und zählen, ob jede Aufgabe genau einmal läuft. Zustand zwischen den Schritten in `$LAB_HOME/drainrestart.json`.

## freezecheck.mjs (G1 Stufe B)

`runuser -u lab -- env PATH=/opt/node24/bin:$PATH HOME=/home/lab node webscale/lab/freezecheck.mjs [--agent Paul] [--pause-after 3] [--hold 10] [--restart]`: Aufgabe mit sechs Werkzeugschritten zu je 3 s, Pause sobald Schritt N läuft, Fortsetzen nach `--hold` Sekunden, auf Wunsch mit Neustart dazwischen. Gibt eine JSON-Zeile aus: Läufe, Sitzungen, doppelte Schritte, erledigt, Sekunden bis fertig.

Der geskriptete Agent setzt mit `--resume <id>` eine Sitzung fort und überspringt die Schritte, die in ihr schon fertig waren (`$LAB_HOME/fake-sessions/<id>.json`). Jeder Schritt landet mit Start und Ende in `$LAB_HOME/fake-steps.jsonl`. Sitzungs-IDs sind gültige UUIDs (`1ab00000-…`), sonst verweigert Paperclip das Fortsetzen.

Mit Werkzeug (sichere Stelle): `--tool-ms 8000` gibt jedem Schritt ein Werkzeug dieser Länge, pausiert wird 1,5 s nach dem Start des Werkzeugs in Schritt N. Die JSON-Zeile nennt dann zusätzlich `secondsPauseToStopped`, `repeatedTools`, `resumedVia` (`resume_after_freeze` heißt: über den gespeicherten Weckruf) und `secondsResumeToDone`. Für den Fall "Frist abgelaufen" das Labor mit `PAPERCLIP_FREEZE_TOOL_GRACE_MS=20000` starten und `--tool-ms 30000` nehmen.

`sh webscale/lab/lcwatch.sh [Agent] [Sekunden]` schreibt parallel mit, wenn sich Status, Lebenszyklus oder dessen Wartegrund (`pendingReason`) eines Agenten ändern. Damit sieht man, worauf ein Pausieren oder Fortsetzen gerade wartet.

Mia hängt seit LAB-226 im Zustand `pausing` (siehe Messung G1 Stufe B). Für Messungen Paul, Sara oder Lena nehmen.

## agentchat.mjs (G2 Stufe D)

`labrun /home/lab/agentchat.mjs [--only zuarbeit,unteraufgabe,frage,pingpong] [--wait 180]` (Kopie nach /home/lab): Lena braucht Paul während ihrer Aufgabe, je Szenario auf einem anderen Weg: Erwähnung im Kommentar (`zuarbeit`), Unteraufgabe mit Blocker (`unteraufgabe`), Fragekarte an Paul (`frage`), gegenseitiges Erwähnen ohne Ende (`pingpong`). Ausgabe als eine JSON-Zeile: Status, Sekunden bis zur Antwort und bis erledigt, Kommentare und Läufe je Agent, Weckgründe von Lena und Paul.
