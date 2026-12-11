# M3 "Warum wartet das?"

## Was
Jede Aufgabe, die gerade nicht bearbeitet wird, nennt in einem Satz ihren Grund und wer etwas tun muss: offene Teilaufgabe, wartende Freigabe, Frage an einen Menschen, Budget erschöpft, Termin (Monitor), geplanter neuer Versuch, blockierende Aufgabe, angehaltener Aufgabenbaum, Agent pausiert, Agent beschäftigt (Warteschlange). Sichtbar auf der Board-Karte und oben im Aufgaben-Chat, mit einem Klick zur Ursache.

## Was Paperclip schon hat
- Viele Einzelteile, verteilt: `blockedInboxAttention` (Grund, Verantwortlicher, Freigabe, Frage, Blatt-Aufgabe; nur in Listen und nur für blockierte Aufgaben, `server/src/services/issues.ts` `listIssueBlockedInboxAttentionMap`), `interruption` (`task-interruption-presentation.ts`, u. a. Budget), `executionBlocker` (`execution-blocker.ts`), `scheduledRetry`, `unblockDescriptor`, Monitor-Felder (`monitor_next_check_at`), `issue_relations`, `issue_tree_holds`, `issue_thread_interactions`, `issue_approvals`, `agents.pause_reason`.
- Anzeigen: `BlockedReasonChip`, `BlockedInboxView` (nur Inbox), `ExecutionBlockerNotice` und `TaskChatBlockerLinks` (Aufgabenseite).
- Es fehlt ein einziger Grund für alle Fälle, auch für Aufgaben, die nicht "blocked" heißen (z. B. in Arbeit, aber Freigabe offen; erledigt-wartend auf Teilaufgaben).

## Wie entwickeln
1. Reine Funktion `resolveWaitingReason(facts)` in `server/src/services/waiting-reason.ts`: nimmt die vorhandenen Teile und liefert `{ kind, label, ownerType, ownerId, targetPath, since }` oder `null` (Aufgabe läuft gerade oder ist fertig). Feste Rangfolge, dokumentiert im Code. Unit-Tests für jeden Fall und für die Rangfolge.
2. Batch-Abfrage für viele Aufgaben auf einmal, angehängt an die vorhandene Ergebnis-Bilanz-Route aus K4 (`issues/outcomes`, Feld `waitingReason`), damit das Board keine Anfrage mehr braucht. Einzelaufgabe: Feld im Ergebnis von `GET /issues/:id`. Integrationstest mit eingebetteter Datenbank pro Fall.
3. UI: eine Zeile auf der Karte (Icon plus kurzer Text, Token-Farben) und ein Hinweis oben im Chat, der `ExecutionBlockerNotice` ergänzt statt doppelt zu zeigen. Komponententests.
4. Live: bei Ereignissen zu Freigaben, Fragen, Relationen und Status die Bilanz neu laden (Muster aus K8).

## Wie prüfen
- Laborszenarien mit bekannter Ursache, je eine Aufgabe: Teilaufgabe offen (`leitung`), Freigabe offen (`freigabe --hold-approvals`), blockiert mit Grund (`blockiert`), blockiert durch Wiederherstellung, geplanter neuer Versuch (`absturz`), Agent pausiert (Pause per API), Budget (Budget auf 0), Monitor-Termin, Frage an Menschen.
- Zahl: Anteil der wartenden Aufgaben, deren Grund auf dem Board richtig steht (vorher: nur blockierte, nur in der Inbox). Klicks bis zur Ursache. Anfragen pro Board. Konsolenfehler.
- Prüfskript `webscale/lab/waitcheck.mjs`: vergleicht Karte mit der Ground Truth des Szenarios.

## Nachtrag nach der Umsetzung (2026-12-11)
- Eigene Route `issues/waiting-reasons` statt Feld in `issues/outcomes`: die Bilanz lässt Aufgaben ohne Ergebnis weg, wartende haben meist keins. Eine Anfrage mehr pro Board.
- Neuer Fall `run_failed` (letzter Lauf gescheitert, kein neuer Versuch geplant), gefunden bei der Nachmessung.
- Baum angehalten und Agent beschäftigt laufen gemeinsam als `queued`.
- Messung: `webscale/docs/messungen/2026-12-11-m3-warum-wartet.md`.
