# ADR 0004: Live-Ansicht und Kanban-Standard gehören in Paperclip, das Plugin behält nur Worker-Funktionen

- Status: angenommen (Vincent, 2026-12-11)
- Datum: 2026-12-11
- Ersetzt: ADR 0001 und ADR 0003 (Oberfläche), ADR 0002 bleibt gültig

## Kontext

Vincent will Code- und Befehlsboxen direkt im normalen Task-Chat sehen, nicht als Box in einer Box über dem Chat. Paperclip 2026.1207.0 bietet im Chatverlauf keinen Plugin-Slot (`commentAnnotation` gibt es nur in der klassischen Ansicht). Ein Plugin kann dort also nichts einfügen.

Paperclip hat die Bausteine schon: Werkzeugzeilen, eine Diff-Ansicht (`TaskChatDiffView`) und Diff-Einträge im Transkript. Für Claude-Agenten bleiben die Diffs leer, weil der Claude-Parser `tool_use_result` (`structuredPatch`, `bashEditDiff`) nicht auswertet. Außerdem ist alles in "Activity" eingeklappt.

Die neue Aufgabenübersicht speichert Liste/Board nicht. Ein Plugin kann dort keinen Standard setzen (ADR 0003, Entscheidung 3).

## Entscheidung

1. Live-Ansicht und Kanban-Standard werden als Änderungen an Paperclip gebaut (`paperclip-patches/0003`, `0004`) und als Pull Requests bei Paperclip vorgeschlagen. Bis dahin laufen sie bei uns als umkehrbarer Patch der gebauten Oberfläche.
   - Der Claude-Parser macht aus `tool_use_result` Diff-Einträge. Inhalte sensibler Dateien (`.env`, Schlüssel) zeigt er nicht.
   - Ein eingeklappter Turn zeigt seine Dateiänderungen und Befehle direkt im Chat, alles andere bleibt in "Activity".
   - Aufgabenlisten öffnen als Board, die eigene Wahl wird gemerkt.
2. Das Plugin verliert seine Oberfläche (Panel, Reiter, Kanban-Overlay) und die Capabilities `ui.detailTab.register` und `ui.action.register`. Es bleibt ein Träger für Worker-Funktionen (`src/features/`, ADR 0002).

## Folgen

- Weniger Code im Plugin, keine doppelte Anzeige, keine Abhängigkeit von internen localStorage-Schlüsseln.
- Unsere Paperclip-Patches müssen nach jedem Paperclip-Update geprüft und neu angewendet werden, bis Upstream sie übernimmt (`paperclip-patches/README.md`).
- Der bisherige Code der Live-Ansicht im Plugin (Parser, Maskierung, Komponenten) ist in der Git-Geschichte erhalten (Branch `feat/live-tab`, Stand `18be7e5`).
