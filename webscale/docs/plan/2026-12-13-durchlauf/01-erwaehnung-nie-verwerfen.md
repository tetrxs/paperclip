# 01 Erwähnung nie verwerfen

## Was

Eine Erwähnung eines Agenten führt immer zu einem Lauf oder zu einem sichtbaren Hinweis, nie zu nichts. Die Sperre bündelt statt zu verwerfen: Erwähnungen, die während eines laufenden Erwähnungslaufs desselben Agenten auf derselben Aufgabe eintreffen, werden dauerhaft zurückgestellt und beim Ende dieses Laufs gebündelt in einem Lauf zugestellt. Der Schleifenschutz zählt Agent-zu-Agent-Wechsel ohne Statusänderung oder Menschenkommentar statt Zeit; an der Grenze weckt Paperclip den Vorgesetzten und schreibt einen Hinweis. Erwähnungsläufe tragen die `issueId` und zählen als Arbeit an der Aufgabe.

## Beleg

- WEB-90: zweite Erwähnung von Lena drei Minuten nach der ersten fiel in die Sperre von 10 Minuten und wurde ohne Protokoll verworfen. Kette WEB-62, WEB-83, WEB-90 stand 5 Stunden.
- 71 von 71 Erwähnungsläufen ohne `issueId` im `contextSnapshot`.

## Referenzen

- `server/src/modules/mention-wake/domain/policy.ts` `planWakes`, `DEFAULT_LIMITS` (`perAgentCooldownMs` 10 min, `perIssuePerHour` 6). Reihenfolge: selbst, Bearbeiter, nicht aufrufbar, Sperre, Grenze pro Aufgabe.
- `server/src/modules/mention-wake/application/use-cases.ts` `createHandleCommentCreated`: `wake: false` wird still verworfen, nur `issue_limit` schreibt einmal einen Hinweis.
- `server/src/modules/mention-wake/application/history.ts` `MentionWakeHistory`: im Speicher, Neustart vergisst alles.
- `server/src/app.ts` `createMentionWakeListener` (um Zeile 1689): `heartbeat.wakeup(..., reason: "mention", contextSnapshot: { wakeReason, paperclipAgentMessage })` ohne `issueId`.
- `server/src/modules/run-dispatch/domain/policy.ts` `decideIssueOwnership` und `server/src/modules/run-dispatch/adapters/postgres.ts` `loadStalenessFacts`: ein Lauf mit `issueId`, dessen Agent nicht Bearbeiter ist, wird als `issue_reassigned` abgebrochen, außer eine Ausnahme ist in der Datenbank belegt. Vorbild Commit `d4f88bdbc` (`isAddressedPendingInteractionWake`).
- Laufende Läufe: Tabelle `heartbeat_runs` (`packages/db/src/schema/heartbeat_runs.ts`), Ereignisse `agent.run.finished|failed|cancelled` (`PLUGIN_EVENT_TYPES` in `packages/shared/src/constants.ts`).

## Wie entwickeln

1. Neue Tabelle `mention_deliveries` (additiv, rückbaubar mit `DROP TABLE`): `companyId`, `issueId`, `agentId`, `commentId`, `authorAgentId`, `authorUserId`, `status` (`pending`, `delivered`, `denied`, `skipped`), `reason`, `runId`, `createdAt`, `deliveredAt`. Jede Erwähnung bekommt eine Zeile, auch die nicht zugestellten. Damit sind Nicht-Zustellungen sichtbar und überstehen einen Neustart.
2. Reine Funktion `planWakes` neu: statt `cooldown` gibt es `defer` (es läuft schon ein Erwähnungslauf dieses Agenten auf dieser Aufgabe) und `loop_limit` (zu viele Wechsel). Unit-Tests zuerst.
3. Schleifenschutz: Anzahl der Agent-zu-Agent-Erwähnungen auf der Aufgabe seit der letzten Statusänderung oder dem letzten Menschenkommentar, aus `issue_comments` und `mention_deliveries` gelesen. Grenze als Konstante (6, wie bisher pro Stunde). An der Grenze: Hinweis in die Aufgabe, Weckruf an den Vorgesetzten (`reportsTo`) des Bearbeiters, sonst kein Weckruf.
4. Zustellen bei Laufende: Listener auf `agent.run.finished|failed|cancelled` im Modul, der zurückgestellte Zeilen dieses Agenten und dieser Aufgabe in einem Lauf bündelt (Prompt nennt alle Kommentare).
5. `issueId` im `contextSnapshot` des Erwähnungslaufs; im Run-Dispatch eine Ausnahme `isMentionDeliveryWake`, belegt durch eine Zeile in `mention_deliveries` mit diesem Lauf, dieser Aufgabe, diesem Agenten (Muster `d4f88bdbc`). Kein Checkout, die Aufgabe bleibt beim Bearbeiter.
6. Jede Nicht-Zustellung (verweigert, Agent pausiert, Fehler) schreibt einen Protokolleintrag und, wenn ein Mensch oder Agent sonst nichts erfährt, einen Hinweis in die Aufgabe.

## Wie prüfen

- Unit-Tests für `planWakes` (defer, loop_limit, Wechselzählung) und den Use-Case mit Fakes (zurückgestellt, gebündelt zugestellt, Hinweis an der Grenze).
- Integrationstest mit eingebetteter Datenbank: Erwähnungslauf hat `issueId` und wird nicht als `issue_reassigned` abgebrochen.
- Labor `durchlauf`, Fall "doppelte Erwähnung": verlorene Erwähnungen vorher und nachher, Totzeit des Falls.

## Nachtrag

- Status `pending` heißt im Code `deferred`; zusätzlich gibt es `failed` (Weckruf scheiterte, mit Grund und Hinweis in der Aufgabe). Spalte `issueStatus` hält den Status der Aufgabe zur Zeit der Erwähnung; der Schleifenschutz braucht ihn, um "ohne Statusänderung" zu erkennen, ohne `activity_log` zu lesen.
- Die alte Grenze pro Aufgabe und Stunde (`perIssuePerHour`) und die Sperre (`perAgentCooldownMs`) sind weg. `application/history.ts` ist gelöscht; der Zustand steht vollständig in `mention_deliveries`.
- Schleifenschutz: gezählt werden Kommentare von Agenten mit zugestellter oder zurückgestellter Erwähnung seit dem letzten Menschenkommentar und solange der Status der Aufgabe gleich bleibt. Ab 6 wird nicht mehr geweckt, der Vorgesetzte des Bearbeiters einmal geweckt (Zeile mit Grund `loop_escalation`) und ein Hinweis geschrieben. Ohne Vorgesetzten bleibt es beim Hinweis.
- Ist die Aufgabe `done` oder `cancelled`, läuft der Erwähnungslauf ohne `issueId`, damit die Laufsteuerung ihn nicht verwirft; die Antwort landet trotzdem in der Aufgabe, weil der Prompt sie nennt.
- Abweichung bei der Zustellung: Mit `issueId` hält Paperclip den Weckruf eines anderen Agenten zurück (`deferred_issue_execution`), solange auf der Aufgabe ein Lauf aktiv ist, und startet ihn danach (`issue_execution_promoted`). `heartbeat.wakeup` liefert dann `null` wie bei einem verworfenen Weckruf. Erste Fassung wertete das als Fehler und schrieb einen falschen Hinweis (Probelauf, LAB-33). Behoben in `902593c40`: das Modul sucht den gehaltenen Weckruf über die Zustell-ID, zählt ihn als zugestellt und als belegt, und verknüpft die Zeile beim Laufende über `contextSnapshot.mentionDeliveryIds` mit dem späteren Lauf. Folge: Erwähnungsläufe auf derselben Aufgabe laufen nacheinander, nicht parallel. Das ist gewollt, weil sonst zwei Läufe gleichzeitig in derselben Aufgabe schreiben.
- Der Prompt sagt zusätzlich, dass eine Erwähnung nur informiert und Arbeit über Prüfstufe, Fragekarte mit `addresseeAgentId` oder `blockedByIssueIds` übergeben wird. Die ausführliche Regel folgt in Schritt 11.
- Es gibt keinen Integrationstest mit eingebetteter Datenbank für den ganzen Weg; die Laufsteuerung ist mit Unit-Tests der Ausnahme `isMentionDeliveryWake` geprüft, der ganze Weg im Labor (`erwaehnung`, `mentionRunsBoundToIssue` 2 von 2, `reassignedCancels` 0).
