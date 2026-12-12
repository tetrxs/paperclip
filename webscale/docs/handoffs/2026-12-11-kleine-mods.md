# Übergabe 2026-12-11: Labor, kleine Mods K2 bis K8, mittlere Mods M1 bis M8, G1 und G2

## Was gemacht wurde

- Labor unter `webscale/lab/`: eigene Instanz (Benutzer `lab`, `~/.paperclip-lab`, Port 3199, eingebettete Datenbank, local_trusted), Testfirma „Labor GmbH“ (LAB) mit Lena als Leitung und Mia, Paul, Emil, Sara. Geskriptete Agenten (`fake-claude.mjs`), Messskript `measure.mjs` mit Szenarien, Prüfskripte pro Mod, Screenshots mit `shoot.mjs`, nachgebautes Discord. Ein Befehl zum Neuaufsetzen, siehe `webscale/lab/README.md`.
- Alle kleinen Mods gebaut, gemessen und nach `webscale/2026.1207` gemergt:

| Mod | Merge | Ergebnis in Kürze |
|---|---|---|
| K3 Agentenfarben | `ae7c1ae0b` | Karte und Chat-Name in der Farbe des Agenten, keine Mehranfragen |
| K2 Live-Status auf Karten | `586787ec9` | Punkt und aktueller Schritt auf der Karte; dabei Paperclip-Fehler behoben (Board bekam laufende Aufgaben nie) |
| K6 Kosten | `2b9468bf5` | Betrag pro Antwort und pro Karte, stimmt mit dem Server, 1 Anfrage mehr pro Board |
| K4 Ergebnis-Bilanz | `5c29127bd` | „3 docs · 2 images · 1 PR“ auf der Karte, 1 Anfrage pro Board |
| K5 Ergebnis-Chips | `15ae4ec1e` | Testzahlen, HTTP-Status, Verbindungsaufrufe als Chips im Chat |
| K8 Freigaben sichtbar | `0b2991e4a` | 3 von 3 wartenden Karten markiert (vorher 0), Seitenleiste „Approvals 3“, Banner, 1 Klick zur Freigabe (vorher kein Weg), Banner weg 0,7 s nach Freigabe |
| K7 Benachrichtigungen | `c4477bdbb` | Discord-DM bei Freigabe, blockiert, fertig, Absturz; 19 bis 134 ms; keine Dubletten; abschaltbar pro Art |

Messungen mit Tabellen und Screenshots: `webscale/docs/messungen/2026-12-11-k*.md`.

- Pläne für M1 bis M5 unter `webscale/docs/plan/2026-12-11-mittlere-mods/` (Merge `f6f48f55e`). Reihenfolge M3, M1, M2, M4, M5.

| Mod | Merge | Ergebnis in Kürze |
|---|---|---|
| M3 „Warum wartet das?“ | `6f068c403` | Grund auf der Karte 8 von 8 (vorher 1 von 8), oben in der Aufgabe 8 von 8 (vorher 2 bis 3), 0 Klicks statt mindestens 1, 1 Anfrage mehr pro Board |
| M1 Leitstand | `20fb0ea60` | 1 Seite statt 4, Kacheln stimmen 25 von 25 mit der API, 105 Anfragen beim Laden statt 429, Ampel wechselt 0,1 bis 0,4 s nach Laufende, Vollbild |
| M2 Übergabe-Zeitleiste | `6fa038c58` | 9 von 9 Aufgaben mit Zeitleiste (vorher keine Dauern), 54 von 54 Prüfungen gegen die Datenbank, jede Wartezeit mit Grund, 2 Anfragen mehr pro Aufgabenseite |
| M4 Medien-Karten | `7f4ce8182` | 5 von 5 Medien ohne Klick sichtbar (vorher 3 von 5, nur Bilder), PDF-Vorschau und Videoplayer im Chat, Vergleich zweier Fassungen mit 0 statt 4 Klicks, etwa 20 KB mehr pro PDF beim Öffnen |
| M5 Ergebnis-Karten | `70ab7f54f` | Nächster Schritt auf der Karte mit 2 Klicks statt Werkzeugwechsel oder Kommentar (der die erledigte Aufgabe wieder öffnet), Ergebnis nach 2,3 bis 3,0 s auf der Karte, Fehlschlag mit lesbarem Grund und nichts halb erledigt, 1 Lauf mit 0,0108 $ je Aktion, 1 Anfrage pro Minute mehr bei offenem PR |

Messungen: `webscale/docs/messungen/2026-12-11-m3-warum-wartet.md`, `-m1-leitstand.md`, `-m2-uebergabe-zeitleiste.md`, `-m4-medien-karten.md`, `-m5-ergebnis-karten.md`.

- Konzepte für G1 Einfrieren und G2 Gespräch statt Funkstille: `webscale/docs/konzepte/g1-einfrieren.md` und `g2-gespraech.md`. Vincent hat beide freigegeben ("Pausieren soll einfrieren"), Entscheidungen stehen am Ende der Konzepte.

| G1 Stufe | Merge | Ergebnis |
|---|---|---|
| A Wartungsmodus übersteht Neustart | `d169db820`, Fix `0d9b06969` | Wartungsmodus nach Neustart 3 von 3 noch an (vorher 0), 0 zurückgehaltene Aufgaben liefen trotzdem (vorher 3 von 3) |
| B Pausieren friert ein | `a86635ed5` | Aufgabe nach Fortsetzen 4 von 4 erledigt (vorher 0 von 3), nie mehr blockiert oder eskaliert, eine Sitzung mit `--resume`, nur der unterbrochene Schritt läuft doppelt, auch mit Neustart in der Pause |
| C Leitung friert ein | `d80176936`, enger gefasst in `125737f60` | Leitung stoppt einen Bericht mit Begründung (vorher 403), Gleichrangige, Vorgesetzte und der Agent selbst bekommen 403, Leitungsstopp und Pausen durch Menschen hebt kein anderer Agent auf; Aufgabe in einer Sitzung fertig, 14,4 s nach dem Fortsetzen |

| G2 Stufe | Merge | Ergebnis |
|---|---|---|
| A Agenten schreiben von sich aus | `125737f60` | Ergebnis, Problem, Lagebericht (`messageKind` am Kommentar) und Fragekarten mit Optionen kommen als DM an (vorher: Frage gar nicht, Texte gar nicht), 0,04 bis 0,25 s, Lageberichte einmal pro 10 Minuten plus Bündel, Flut auf 6 pro Stunde gedeckelt, kein zusätzlicher Lauf, Links in allen DMs |
| B Antworten zurück in die Aufgabe | `41883c906` | Antwort auf eine DM landet als Kommentar des Menschen in der ursprünglichen Aufgabe und weckt den Agenten (vorher: keine Verbindung zur Aufgabe), Auswahlfragen haben Knöpfe und sind mit einem Klick beantwortet, gleiche Prüfung wie in der Weboberfläche, jede DM steht in `board_notify_messages` |
| D Agenten untereinander | `e3027e1a8` | Fragekarte an einen anderen Agenten wird beantwortet (vorher: dessen Lauf abgebrochen, Frage blieb offen), fertig nach 3,6 s; Antwort auf eine Erwähnung weckt sofort, fertig nach 3,2 s statt 17 bis 32 s; Unteraufgabe 3,2 s; Erwähnungsschleife wird weiter gestoppt |

| Oberfläche | Merge | Ergebnis |
|---|---|---|
| M6 Navigation | `e4a5397c1` | Oben nur Dashboard, Tasks, Inbox; kein "New task" oben links; Chat unter More; "Projects" mit Aufgaben in Statusfarbe statt Recents. Dashboard 1 statt 2 Klicks, Aufgabe im Projekt 2 statt 4, Chat 2 statt 1, 99 statt 102 Anfragen |
| M7 ein Eingang | `ffbbb0f5f` | Zeile "Approvals" weg, Freigabelisten führen in die Inbox, Freigabe an 1 statt 2 Orten; Ergebnis- und Problem-Meldungen der Agenten als "From your agents" (vorher nirgends außer in der Aufgabe), ohne Zähler, ausblendbar bis zur nächsten Meldung |
| M8 Dashboard | `d277b321d` | Festes Dashboard mit Needs you, Running now, Finished this week, Stuck, Projects, Costs; vier Vorlagen oben rechts; beantwortet 4 von 4 Tagesfragen (vorher 2), 97 statt 160 Anfragen; Agenten-Dashboards geparkt unter More, Startseite bleibt Dashboard |

Messungen: `-g1a-wartung-neustart.md`, `-g1b-pausieren-einfrieren.md`, `-g1c-leiter-einfrieren.md`, `-g2a-nachrichten.md`, `-g2b-antworten.md`, `-g2d-agenten-untereinander.md`, `-m6-navigation.md`, `-m7-ein-eingang.md`, `-m8-dashboard.md`.

## Entscheidungen, die ich getroffen habe

- K7 speichert die Schalter in einer neuen Tabelle `user_notification_preferences` (Migration 0514). Sie ist rein additiv und mit `DROP TABLE` rückbaubar, deshalb nicht vorher gefragt.
- K7 nutzt Paperclips vorhandenen Discord-Bot und schickt per REST. Ein Webhook kann keine DMs an Personen schicken.
- Echte DMs an Vincent gibt es noch nicht. Dafür braucht es sein Bot-Token in Paperclip und sein Go (Plan 08).
- M3 bekam eine eigene Leseroute statt eines Felds an `issues/outcomes`, weil die Bilanz Aufgaben ohne Ergebnis weglässt.
- M5: Paperclip mergt nicht selbst, der Agent führt jede Aktion aus, auch das Mergen. Grund: GitHub-Zugangsdaten gibt Paperclip nur innerhalb eines Agentenlaufs heraus. Ein eigener Schreibweg zu GitHub im Namen eines Menschen ist **deine Entscheidung**. Keine neue Tabelle, alles in den Metadaten des Ergebnisses.
- M5: Der Aktionslauf ist nicht an die Aufgabe gebunden (wie ein Erwähnungs-Weckruf), weil Paperclip Weckrufe zu erledigten Aufgaben abbricht. Folge: keine Live-Pille auf der Aufgabe für diesen Lauf.
- G1 C: Vincent hat mir die Frage überlassen, ob Agenten Pausen aufheben dürfen. Ich habe es enger gefasst: Ein Agent setzt sich nie selbst fort, Pausen durch Menschen heben nur Menschen auf, Leitungsstopps nur die Leitung, ihre Leitungen und das Board. Pausen durch das System (Budget) bleiben wie bei Paperclip.
- G2 A: Kein eigener Nachrichtenweg, sondern ein Feld `messageKind` am normalen Kommentar. So gelten alle Rechte und die Anzeige des Kommentarwegs, und die Nachricht steht immer auch in der Aufgabe. Fragen laufen über die vorhandenen Fragekarten.
- G2 B: Neue Tabelle `board_notify_messages` (Migration 0515), rein additiv, mit `DROP TABLE` rückbaubar, deshalb nicht vorher gefragt. Bestätigungsanfragen bekommen keine Knöpfe, weil an ihnen Werkzeugfreigaben und Geheimnisse hängen, die Paperclip nur auf dem vollen Weg prüft. Antworten per Reply gehen trotzdem als Kommentar in die Aufgabe.
- G2 B: Den Rückweg kann das Labor nicht fahren, weil Paperclip die Gateway-Adresse von Discord fest eingebaut hat. Gemessen wird er mit Paperclips eigenem Testaufbau für Chat-Kanäle (echte Datenbank, echter Chat-Eingang).
- Links in DMs: Das Labor setzt `PAPERCLIP_PUBLIC_URL`. Für Vincents Server steht in `webscale/ops/README.md`, wie man es prüft.
- Echte Claude-Agenten habe ich noch nicht eingesetzt. Alle Mods bisher betreffen Anzeige und Abläufe, keine Qualität der Agentenarbeit, und die geskripteten Agenten messen das reproduzierbar und ohne Kosten.
- G2 D: Neu gebaut ist nichts; Erwähnung, Unteraufgabe mit Blocker und Fragekarte an einen Agenten gibt es in Paperclip schon. Behoben sind zwei Fehler, die zwei dieser Wege kaputt oder langsam machten. Ob ein Fragen-Adressat auf fremder Aufgabe laufen darf, prüft die Laufvergabe in der Datenbank, nicht am Text des Weckgrunds.

## Was aufgefallen ist (Paperclip, nicht behoben)

- Konsolenfehler 404 auf jeder Aufgabenseite (bekannt seit K2).
- Board unter Tasks: Spalten rechts liegen bei 1440 px außerhalb des Bildes.
- Die Chat-Ansicht der Aufgabe hat keinen Reiter „Activity“. Freigaben waren von dort nicht erreichbar (K8 löst das mit Banner).
- `claude_local` liefert keinen aktuellen Werkzeugnamen (`currentToolName` leer).
- Die Listenansicht (IssuesList) zeigt nichts von K2 bis K8.
- Mobile Leiste unten zeigt nur Inbox, keine Freigaben.
- Ein Agent kann eine Aufgabe nur mit sich selbst als Verantwortlichem blockieren, nie mit „board“. Wer Hilfe vom Menschen braucht, muss eine Freigabe anfragen.
- Abgestürzte Läufe wiederholt Paperclip ohne Ende (LAB-110 lief über 15 Minuten weiter).
- Zwischen zwei Wiederholungsrunden ist für eine abgestürzte Aufgabe kein neuer Versuch geplant. Sie hängt dann ohne Hinweis. M3 nennt das jetzt („Emil's last run failed“).
- Ein Kommentar auf eine erledigte Aufgabe öffnet sie wieder (`issue_reopened_via_comment`), auch wenn man nur um einen Handgriff bittet.
- Die Aufgabenseite fragt bei jeder Aufgabe nach dem Plan-Dokument und bekommt 404, wenn es keins gibt (das ist der bekannte Konsolenfehler).
- Paperclip erlaubt jedem Agenten mit `canCreateAgents`, jeden Agenten fortzusetzen (in unserem Fork jetzt enger, siehe Entscheidungen).
- Eine Antwort auf eine DM des Bots landet bei Paperclip in einer neuen Discord-Aufgabe statt in der Aufgabe, um die es ging (in unserem Fork für Antworten auf Benachrichtigungen gelöst, G2 B). Bestätigungsanfragen haben auf Discord keine Knöpfe.
- Weckrufe zu erledigten Aufgaben werden abgebrochen, selbst mit `resumeIntent` (`continuation_task_ownership_changed`).
- curl gegen die Laborinstanz wird von local_trusted mit 401 abgewiesen, Node-fetch nicht.
- Ein Lauf, der abgebrochen wird, bevor ein Prozess startet, kann eine Pause für immer in `pausing` festhalten (`legacy_stop_unproven`). Im Labor betrifft das Mia.

## Kandidaten für Paperclip

In `webscale/CHANGES.md`: Board bekam laufende Aufgaben nicht (K2), Eskalation auf blockiert ohne Domain-Ereignis (K7), Wartungsmodus über Neustart (G1 A), Sitzung eines gestoppten Laufs geht verloren, Claude-Adapter gibt bei Abbruch keine Sitzung zurück, Wiederherstellung blockiert die Aufgabe eines gerade pausierten Agenten (G1 B), Fragekarte an einen Agenten wird nie beantwortet, vor dem Start abgebrochene Reparatur sperrt die Aufgabe (G2 D).

- M6 bis M8 gelten für die Coordinator-Oberfläche. Die klassische Oberfläche behält ihre Seitenleiste, die Approvals-Liste und das alte Dashboard.
- M7: Meldungen der Agenten zählen nicht im Inbox-Zähler, weil sie keine Entscheidung verlangen. Ausblenden nutzt die vorhandenen Inbox-Dismissals mit dem Schlüssel `update:<Aufgabe>`, keine Schemaänderung.
- M8: Agenten-Dashboards parken heißt: `resolveCompanyHomePath` gibt immer `/dashboard` zurück, der vorhandene Schalter `enableResponsibilities` blendet nur noch "Agent dashboards" unter More ein. Das gilt auch für die klassische Oberfläche (dort ist die Startseite mit Schalter jetzt ebenfalls das Dashboard). Vorlagen im Browser, nicht pro Person gespeichert.

## Was offen bleibt

- M5: Nach 15 Minuten ohne Antwort sagt die Karte das und bietet die Knöpfe wieder an (2026-12-12). Mit echtem Claude-Agent noch nicht gemessen. Leiste nur im Chat, nicht auf der Board-Karte.
- M4: Paarung von Bildfassungen liest nur Dateinamen, weil Anhänge kein Metadatenfeld haben. Am 2026-12-12 bewusst nicht geändert: ein Feld wie `replacesAttachmentId` wäre eine Schemaänderung, die Frage liegt bei Vincent. Die Screenshot-Vorschau am Werkzeugaufruf ist bewusst nicht gebaut, siehe Messung.
- M3: Laborszenarien für Budget und Monitor ergänzt, 10/10 in allen vier Ansichten (2026-12-12).
- G1 sichere Stelle (2026-12-12, Branch `feat/freeze-safe-point`, gemergt): Pausieren lässt ein offenes Werkzeug bis 120 s fertig werden, sonst Vermerk `interruptedTool` und Hinweis beim Fortsetzen. Messung `webscale/docs/messungen/2026-12-12-g1-sichere-stelle.md`. Nebenbei behoben: Fortsetzen lief seit Stufe B als Wiederholung statt über den Weckruf; ein Fortsetzen nach spätem Einfrieren brauchte bis zu zwei Minuten (jetzt 28 s bis fertig, davon gut 20 s Arbeit); der Werkzeug-Merker vergaß abgebrochene Läufe nie, eine spätere Pause wartete dann 120 s auf ein Werkzeug, das es nicht mehr gab. Offen: Adapter ohne stream-json frieren wie bisher sofort ein. Labor: `webscale/lab/lcwatch.sh` zeigt, worauf der Lebenszyklus wartet.
- G2: Stufe C (bevorzugter Kanal, Ruhezeiten) ist zurückgestellt. Mail und Chat in Paperclip sind gestrichen, Vincent hatte sie nie verlangt. Takt und Bündel leben bisher nur im Speicher.
- Reihenfolge laut Vincent ("joo passt so"): M6 bis M8 sind fertig. Als Nächstes das Konzept für G3 mit Laborversuchen, dann auf sein Ok warten.
- G3 (2026-12-12): Konzept mit Laborversuchen steht in `webscale/docs/konzepte/g3-verbund.md`, Branch `feat/federation-lab`. Wartet auf Vincents Ok, im Produkt ist nichts gebaut. Laborwerkzeuge in `webscale/lab/verbund/`: zweites Labor B (`LAB_HOME=/home/lab/.paperclip-lab-b`, Port 3399), Brücke auf 127.0.0.1:3499 (beide Labore brauchen `PAPERCLIP_HTTP_ADAPTER_PRIVATE_ENDPOINT_ALLOWLIST=http://127.0.0.1:3499`), Ablauf: `setup.mjs`, `rekey.mjs`, `bridge.mjs`, dann `fedcheck.mjs frage|pingpong|unpaired|scope|text` und `fedshot.mjs`. Zustand in `/home/lab/verbund.json`, Protokoll in `/home/lab/verbund-log.jsonl`. `lab.sh` behält jetzt `LAB_HOME`, wenn es zum Nutzer lab wechselt.
- G3 gebaut (2026-12-12, nach Vincents Go): Branch `feat/federation`, gemergt in `webscale/2026.1207`. Modul `server/src/modules/federation/`, Host `server/src/services/federation-host.ts`, Routen `server/src/routes/federation.ts`, UI-Reiter Partners `ui/src/components/ProjectFederation.tsx`. Migration 0516 (nur neue Tabellen). Entscheidungen E14 bis E20 im Konzept, Messung `webscale/docs/messungen/2026-12-12-g3.md`. Offen: echte Claude-Agenten, große Videos. Nichts auf dem echten Server eingespielt.
- G3 Abholen hinter Firewall (2026-12-12, Branch `feat/federation-pull`, gemergt): Schleifen in `server/src/services/federation-puller.ts`, gestartet in `index.ts`. Entscheidungen E21 bis E25 im Konzept, Messung `webscale/docs/messungen/2026-12-12-g3-abholen.md`. Weiterleitung enger gefasst (E26, `webscale/docs/messungen/2026-12-12-g3-weiterleitung.md`): in der eigenen Aufgabe nur Erwähnung oder eine Antwort auf die letzte Partnernachricht, Systemhinweise nie.
- Avatar-Baukasten (2026-12-12, Branch `feat/agent-avatar-builder`, gemergt): DiceBear 9.4.3 im Server, fünf Stile, Dialog auf der Agentenseite. Messung `webscale/docs/messungen/2026-12-12-avatare.md`. Entscheidung: Zeichnen auf dem Server statt im Browser, damit jede Ansicht (auch Partner) nur eine Bildadresse braucht und das UI-Paket nicht wächst. Offen: Baukasten beim Anlegen, Posen für gebaute Avatare.
- G3 Partner sichtbar und ansprechbar (2026-12-12, Branch `feat/federation-partner-view`, gemergt): E27 bis E30 im Konzept, Messung `webscale/docs/messungen/2026-12-12-g3-partneransicht.md`. Achtung: Commit `27a74e9f1` heißt "document federation and agent-updates routes in OpenAPI", enthält aber auch den ganzen Avatar-Baukasten (versehentlich zusammen gestaged, ohne Force-Push nicht mehr zu trennen).
- G3 Experiment Learnings (2026-12-12, Branch `feat/federation-learnings-experiment`, gemergt): zwei geteilte Agenten pro Seite, zwei Pläne parallel. Learnings kommen in 0,1 bis 0,2 s beim richtigen Emil an, Notizen bleiben daheim, Chefs ungestört. Schwächen: Learning landet als eigene Gesprächsaufgabe, kein Rundruf, kein gemeinsamer Ort (Ideen G3 L1, L2). Messung `webscale/docs/messungen/2026-12-12-g3-lernen.md`, Skript `webscale/lab/verbund/lernen.mjs`.
- Standard-Avatar (2026-12-12, Branch `feat/default-built-avatar`, gemergt): Schleim-Figur ist überall raus, `resolveAgentAppearance` ergänzt einen Standard (`defaultBuiltAvatar(id)`), keine Migration. Messung `webscale/docs/messungen/2026-12-12-standard-avatar.md`. `ui/src/lib/clipboard-usage.test.ts` ist schon vorher rot (direkter Clipboard-Aufruf irgendwo), nicht angefasst.
- G3 L2 gemeinsame Learnings (2026-12-12, Branch `feat/federation-shared-learnings`, gemergt): E31 im Konzept, Messung `webscale/docs/messungen/2026-12-12-g3-learnings.md`, Skripte `lernen2.mjs` und `lshot.mjs`, Fake-Agent kennt `{"learning": ...}`. Migration 0517 (neue Tabelle) muss beim Release mit.
- Kandidaten aus G3 B: `notifyDeliveryWork` wirft außerhalb einer Transaktion, die Signatur sagt das nicht.
- Kandidaten aus G3: `task_bridge`-Schlüssel mit nur `projectId` kann im eigenen Projekt keine Aufgabe anlegen (Projektprüfung beim Anlegen); `task_bridge` darf Firmendaten lesen.
- M8: "Finished this week" zählt erledigte Aufgaben; die Wörter der Vorlage ("posts", "items") sind nur Beschriftung. Eigene Ergebnisarten aus K4 könnten das später genauer machen.
- Vincents Nachricht vom 2026-12-11 abends: M6 Navigation (drei feste Punkte, kein "New task", Projekte statt Recents), M7 ein Eingang, M8 globales Dashboard mit Voreinstellungen und geparkten Agenten-Dashboards, G3 Verbund zwischen Paperclip-Servern (erst Konzept und Laborversuche). Alles in `webscale/docs/ideen.md`. Erst die laufenden Sachen fertig machen.
- K7: Wiederholung bei gescheiterter DM, Entprellung übersteht keinen Neustart.

## Für die nächste Sitzung

- Labor starten: `runuser -u lab -- bash -c "cd /home/user/paperclip && HOME=/home/lab bash webscale/lab/lab.sh start"`. Servercode lädt nicht neu, UI schon.
- Skripte als `lab` ausführen (`labrun`, `labsql`). Läuft etwas als root, `chown -R lab` auf dist und .cache.
- Server-Typecheck: `cd server && runuser -u lab -- env PATH=/opt/node24/bin:$PATH HOME=/home/lab PAPERCLIP_TYPECHECK_LOW_MEMORY=1 node scripts/typecheck-layers.mjs`. Die Gesamtprüfung bricht am fehlenden cargo ab.
- G1 B prüfen: `freezecheck.mjs --agent Paul` (siehe Labor-README). Mia hängt in `pausing`, nicht für Messungen nehmen.
- G1 C prüfen: `leaderfreeze.mjs` (legt API-Schlüssel an und widerruft sie wieder).
- G2 prüfen: nachgebautes Discord starten (`fake-discord.mjs`, läuft nicht von selbst), `discord-link.mjs`, dann `messagecheck.mjs [--bundle-wait 630] [--only frage,ergebnis]`. Knöpfe und Nachrichten-IDs stehen im DM-Protokoll, gespeicherte DMs mit `PGPASSWORD=paperclip psql -h 127.0.0.1 -p 54329 -U paperclip -d paperclip -c 'select * from board_notify_messages'`.
- G2 B Rückweg prüfen: `server/src/__tests__/chat-channels/board-notify-answers.integration.test.ts`.
- G2 D prüfen: `agentchat.mjs [--only zuarbeit,unteraufgabe,frage,pingpong]` (siehe Labor-README).
- Das M3-Szenario `waiting.mjs` pausiert Paul. Für M2 habe ich ihn wieder aufgenommen. Wer `waiting.mjs` neu laufen lässt, muss ihn danach wieder aufnehmen (`POST /api/agents/<id>/resume`).
- „Vorher“ messen: `git checkout <commit> -- ui/src` (UI lädt live) oder Server auf altem Stand neu starten. Achtung: neue Dateien bleiben dabei liegen.
- M7 prüfen: `inboxcheck.mjs [--seed 2] [--width 390]`. M8 prüfen: `dashcheck.mjs [--preset admin] [--width 390]` und `dashpark.mjs` (schaltet Responsibilities für den Lauf an und danach wieder aus).
- G3 prüfen: Labor B starten (`LAB_HOME=/home/lab/.paperclip-lab-b LAB_PORT=3399`), dann `webscale/lab/verbund/g3run.mjs setup|frage|unshared|pingpong|pause` und `g3shot.mjs <Aufgabe A> <Aufgabe B>`. Zustand in `/home/lab/g3.json`. Hinter Firewall: `G3_STATE=/home/lab/g3fw.json G3_FIREWALL=noaddress g3run.mjs setup`, dann `frage`, `switch`, `status`; Screenshots mit `G3_SHOT=g3fw`. Integrationstest: `server/src/__tests__/federation.test.ts`.
- M5 prüfen: `measure.mjs aktionen`, dann `resultcardcheck.mjs --task LAB-… --act merge`. Eine Aktion verbraucht die Aufgabe (danach kein Knopf mehr), also für jede Messung frische Aufgaben anlegen.
- Offene Punkte und Ideen (2026-12-12, Branch `feat/open-points-and-ideas`, gemergt): M3 Budget und Monitor, M5 "keine Antwort", A1 Palettenfarbe im Avatar, G3 L1 Hinweis in der laufenden Aufgabe, Zwischenablage im Verbund. Messung `webscale/docs/messungen/2026-12-12-offene-punkte.md`. G2 Stufe C bleibt zurückgestellt bis zu einer Woche echter DMs. Befund: Mia hängt im Labor für immer in `pausing` (`legacy_stop_unproven`, Lauf ohne Prozess abgebrochen), Paperclips Code, nicht geändert; Messungen mit `measure.mjs --swap Mia:Sara`. Testagent Neu9073 (aus dem Avatar-Test) im Labor beendet (terminate). Kasse bleibt, er gehört zum M3-Budgetfall.
- Git-Installation (2026-12-12, Branch `fix/runner-capabilities`): Fähigkeiten-Inventar des Runners neu erzeugt, `server/ui-dist` beim Verpacken vorbereitet. Ende-zu-Ende-Test mit `npx paperclipai@latest install --repo tetrxs/paperclip --ref fix/runner-capabilities` als root mit eigenem `HOME`, Rust aus `/root/.cargo`, `npm_config_workspace_concurrency=1 CARGO_BUILD_JOBS=2`; dabei beide Labore gestoppt (Speicher). Ergebnis: Installation, Start, `update` und `--rollback` laufen, siehe `webscale/docs/messungen/2026-12-12-git-installation.md`. Testinstallation unter `/home/user/relhome` (gehört `lab`), Rust lesbar unter `/opt/rust`.
- Release-Weg (2026-12-12, Branch `feat/release-path`, gemergt): `webscale/ops/release.sh` und `webscale/ops/RELEASE.md`. Das erste Release (Tag und Zweig `webscale/stable`) ist vorbereitet, aber nicht gemacht: wartet auf Vincents Go. Danach installieren Kollegen mit `npx paperclipai@latest install --repo tetrxs/paperclip --ref webscale/stable --yes`.
- Umstieg einer laufenden Instanz (2026-12-13, Branch `feat/cutover-guide`): `webscale/ops/UMSTIEG.md` mit Hürden für Flow, `webscale/ops/snapshot.mjs` zählt vorher und nachher alle Tabellen. Am Labor A und an der Testinstallation geprüft. Auf Vincents Server noch nicht ausgeführt: diese Sitzung hat keinen SSH-Zugang.
