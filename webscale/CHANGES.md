# Unsere Änderungen gegenüber Paperclip 2026.1207.0

Basis: Paperclip `2026.1207.0`, Commit `89c6e38ad` (`webscale/BASE_COMMIT`). Arbeitszweig: `webscale/2026.1207`.

| Änderung | Art | Wo im Code | Bei Paperclip |
|---|---|---|---|
| Nach einer Übergabe an sich selbst geht der Weckruf des nächsten Zuständigen nicht mehr verloren | Fehlerbehebung | `server/src/services/heartbeat/handoff-owner-rewake.ts`, `heartbeat.ts` | gleiche Ursache wie paperclipai/paperclip#23178, dort mit Messwerten kommentiert |
| Jeder `agents.invoke` eines Plugins bekommt einen eigenen Lauf, kein Prompt geht verloren | Fehlerbehebung | `server/src/services/plugin-host-services.ts` | paperclipai/paperclip#24518 |
| Dateiänderungen (Diff, auch per Befehl) und Befehle mit Ausgabe stehen direkt im Task-Chat | Funktion | `packages/adapters/claude-local/src/ui/edit-diffs.ts`, `ui/src/components/task-chat/TaskChatInlineChanges.tsx` | noch nicht vorgeschlagen |
| Aufgabenlisten öffnen als Kanban-Board, die eigene Wahl bleibt gespeichert | Funktion | `ui/src/lib/task-layout-preference.ts`, `ui/src/pages/CoordinatorTasks.tsx` | noch nicht vorgeschlagen |
| Wartungsmodus: neue Läufe warten, laufende enden normal; Schalter und Banner | Funktion | `ui/src/components/maintenance/` (nutzt Paperclips Task-Drain) | noch nicht vorgeschlagen |
| Erwähnte Agenten antworten | Funktion | `server/src/modules/mention-wake/` | noch nicht vorgeschlagen |
| Jeder Agent hat einen lesbaren Akzentton seiner Palette: Name im Task-Chat und linke Kante der Board-Karte (K3) | Funktion | `ui/src/lib/agent-accent.ts`, `ui/src/index.css` (`--agent-accent-*`), `TaskChatBubble.tsx`, `KanbanBoard.tsx` | noch nicht vorgeschlagen |
| Board-Karten zeigen laufende Arbeit: Punkt in Agentenfarbe und aktueller Schritt aus dem Laufprotokoll, für jeden Adapter (K2) | Funktion | `ui/src/lib/live-step.ts`, `ui/src/hooks/useBoardLiveSteps.ts`, `KanbanBoard.tsx` | noch nicht vorgeschlagen |
| Kosten sichtbar: Betrag pro Antwort im Task-Chat und Summe pro Aufgabe (mit Unteraufgaben) auf der Board-Karte, über eine neue Leseroute `costs/by-issue` (K6) | Funktion | `server/src/services/costs.ts` (`byIssues`), `server/src/routes/costs.ts`, `ui/src/lib/cost-label.ts`, `ui/src/hooks/useIssueCosts.ts`, `KanbanBoard.tsx`, `TaskChatBubble.tsx` | noch nicht vorgeschlagen |
| Board-Karten zeigen, was eine Aufgabe hervorgebracht hat („3 docs · 2 images · 1 PR · 4 files +120 −30“), über eine neue Leseroute `issues/outcomes` (K4) | Funktion | `server/src/services/issue-outcomes.ts`, `server/src/routes/issues.ts`, `ui/src/lib/outcome-label.ts`, `ui/src/hooks/useIssueOutcomes.ts`, `KanbanBoard.tsx` | noch nicht vorgeschlagen |
| Ergebnis-Chips im Aufgaben-Chat („212 passed, 3 failed“, „HTTP 404“, „Notion · done“), Verbindungsaufrufe, die etwas ändern oder scheitern, direkt als Karte im Chat (K5) | Erlebnis | `ui/src/components/task-chat/tool-result-chip.ts`, `TaskChatToolResultChip.tsx`, `TaskChatInlineChanges.tsx`, `TaskChatToolCard.tsx`, `ui/src/index.css` | noch nicht vorgeschlagen |
| Wartende Freigaben fallen auf: Marke „Waiting for your approval“ auf der Board-Karte, Banner über dem Aufgaben-Chat, Zeile „Approvals“ mit Zähler in der Seitenleiste, je ein Klick zur Freigabe, live aktualisiert (K8) | Erlebnis | `server/src/services/issue-outcomes.ts`, `ui/src/lib/pending-approval.ts`, `ui/src/components/IssueApprovalBanner.tsx`, `KanbanBoard.tsx`, `Sidebar*.tsx`, `CoordinatorSidebar.tsx`, `LiveUpdatesProvider.tsx` | noch nicht vorgeschlagen |
| Benachrichtigungen als Discord-DM: Freigabe nötig, Aufgabe blockiert, Aufgabe fertig, Lauf fehlgeschlagen; pro Art in den Profileinstellungen abschaltbar, Abstürze einmal pro Aufgabe statt pro Wiederholung, über Paperclips vorhandenen Bot; neue Tabelle `user_notification_preferences` (Migration 0514, additiv) (K7) | Funktion | `server/src/modules/board-notify/`, `server/src/routes/notification-preferences.ts`, `packages/db/src/schema/user_notification_preferences.ts`, `ui/src/components/NotificationPreferencesControl.tsx` | noch nicht vorgeschlagen |
| Wartende Aufgaben nennen ihren Grund in einem Satz, auf der Board-Karte und über dem Aufgaben-Chat: Freigabe, Frage, blockierende Aufgabe, offene Teilaufgaben, Agent pausiert, Budget, neuer Versuch geplant, letzter Lauf gescheitert, Termin, blockiert mit Grund, Prüfung, niemand zugewiesen, in der Warteschlange; über eine neue Leseroute `issues/waiting-reasons` (M3) | Funktion | `server/src/services/waiting-reason.ts`, `packages/shared/src/types/waiting-reason.ts`, `ui/src/lib/waiting-reason.ts`, `ui/src/components/WaitingReasonLine.tsx`, `ui/src/components/IssueWaitingReasonNotice.tsx` | noch nicht vorgeschlagen |
| Leitstand für den zweiten Monitor: eine Kachel pro Agent mit Ampel (arbeitet, wartet, frei, pausiert, Fehler), Aufgabe, aktuellem Schritt oder Wartegrund, Kosten heute und offenen Freigaben; Vollbild, aktualisiert sich live, nur vorhandene Routen (M1) | Funktion | `ui/src/pages/ControlRoom.tsx`, `ui/src/lib/control-room.ts`, `ui/src/components/ControlRoomTile.tsx` | noch nicht vorgeschlagen |
| Übergabe-Zeitleiste über dem Aufgaben-Chat: Balken mit Abschnitten in Agentenfarbe (arbeitet, noch nicht begonnen, wartet mit Grund), Punkte pro Lauf, Bilanz in einer Zeile („Paul 3s · Mia 2s · waited 1s“), aufklappbar mit Uhrzeiten (M2) | Funktion | `ui/src/lib/handoff-timeline.ts`, `ui/src/components/HandoffTimeline.tsx` | noch nicht vorgeschlagen |
| Medien im Aufgaben-Chat ohne Klick: PDF-Vorschau der ersten Seite (Browser-Betrachter, lädt erst in der Nähe des sichtbaren Bereichs), Video spielt im Chat, zwei Fassungen eines Bildes (v1/v2, before/after, vorher/nachher) unter einem Vergleichsregler; PDFs in der Ergebnis-Bilanz als eigene Zahl (M4) | Funktion | `ui/src/lib/media-pairs.ts`, `ui/src/components/media/`, `ui/src/components/artifacts/v1/ArtifactFileRow.tsx`, `ui/src/components/task-chat/TaskChatImageGrid.tsx`, `server/src/services/issue-outcomes.ts` | noch nicht vorgeschlagen |
| Testlabor: eigene Instanz, Testfirma, geskriptete Agenten, Messskripte | Betrieb | `webscale/lab/` | nicht vorgesehen |
| Betriebsskripte, Doku | Betrieb | `webscale/` | nicht vorgesehen |

## Kandidaten für Paperclip

Kleine, allgemein nützliche Fehlerbehebungen, als eigene Commits gehalten.

| Fehler | Commit | Wo |
|---|---|---|
| Das Board unter Tasks zeigte nie, dass ein Agent arbeitet: die Seite berechnete die laufenden Aufgaben, gab sie aber nicht an `KanbanBoard` weiter | `fix(ui): show live runs on the tasks page kanban board` (41ad2f83c) | `ui/src/pages/CoordinatorTasks.tsx` |
| Wenn die Wiederherstellung eine Aufgabe aufgibt und auf blockiert setzt (`issue.disposition_repair_escalated`), entstand kein Domain-Ereignis; Plugins und Kernfunktionen sahen den Statuswechsel nie | `fix(server): publish the recovery escalation that blocks a task as issue.updated` | `server/src/services/activity-log.ts` |

Was als Nächstes kommt: `webscale/docs/ideen.md`.
