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
| Testlabor: eigene Instanz, Testfirma, geskriptete Agenten, Messskripte | Betrieb | `webscale/lab/` | nicht vorgesehen |
| Betriebsskripte, Doku | Betrieb | `webscale/` | nicht vorgesehen |

## Kandidaten für Paperclip

Kleine, allgemein nützliche Fehlerbehebungen, als eigene Commits gehalten.

| Fehler | Commit | Wo |
|---|---|---|

Was als Nächstes kommt: `webscale/docs/ideen.md`.
