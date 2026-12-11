# Archiv: tetrxs/paperclip-live

Das frühere Plugin "Live", bevor alles in diesen Fork gewandert ist (ADR 0001). Nur zum Nachschlagen, wird nicht gebaut oder getestet.

| Pfad | Inhalt |
|---|---|
| `plugin/` | letzter Stand mit Oberfläche (Commit `18be7e5`): Live-Ansicht, Parser für Claude-Laufprotokolle, Maskierung von Secrets, Test-Erkenner (`src/ui/model/tests.ts`), Kanban-Overlay, Modul mention-wake, Tests, Fixtures, Browser-Tests |
| `plugin/docs/` | ADR 0001 bis 0003, Lenas Design-Entwurf (`design/`), Recherche zu Laufprotokollen, Plan V1, Übergaben, Abnahme-Screenshots |
| `nachtrag/` | ADR 0004 (Umzug in Paperclip) und die letzte Übergabe aus dem Plugin-Repo |

Was davon heute im Fork lebt: Diffs und Befehle im Chat (`ui/src/components/task-chat/TaskChatInlineChanges.tsx`), Kanban als Standard, Erwähnungen (`server/src/modules/mention-wake/`). Brauchbar für spätere Mods: Test-Erkenner (K5), Maskierung von Secrets, Fixtures im echten Protokollformat.

Hinweis: In `plugin/tests/fixtures/secrets.json` und `secrets.ndjson` ist ein gefälschter GitLab-Token unkenntlich gemacht, weil GitHubs Push-Schutz ihn sonst blockiert. `build-fixtures.mjs` erzeugt die Dateien wieder vollständig.
