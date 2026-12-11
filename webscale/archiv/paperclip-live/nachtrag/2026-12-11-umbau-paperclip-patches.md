# Übergabe 2026-12-11: Live-Ansicht und Kanban in Paperclip, Plugin nur noch Worker

## Was gemacht wurde
- Vincent wollte Code- und Befehlsboxen direkt im Task-Chat, ohne Box in der Box. Ein Plugin kommt nicht in den Chatverlauf, deshalb ADR 0004: Änderungen an Paperclip selbst.
- `paperclip-patches/0003`: Claude-Parser wertet `tool_use_result` aus (Edit, Write, MultiEdit, Bash mit `bashEditDiff`), eingeklappte Turns zeigen Diffs und Befehle direkt im Chat. 9 neue Tests, Task-Chat-Suite grün.
- `paperclip-patches/0004`: Aufgabenlisten öffnen als Kanban-Board, die Wahl wird pro Firma gemerkt. 3 neue Tests.
- Beide Patches plus die zwei Fixes liegen in `paperclip-patches/`, angewendet auf `v2026.1207.0`. Die Oberfläche wird auf dem Server aus diesem Stand gebaut (`/root/paperclip-patches/chat-inline/`).
- Plugin 0.4.0: Panel, Reiter, Kanban-Overlay und deren Capabilities entfernt. Bleibt: `mention-wake`.

## Was aufgefallen ist
- Paperclip lädt bei älteren Läufen im Chat nur die letzten 32 KB des Protokolls ("More run output" lädt mehr). Diffs alter Läufe erscheinen deshalb erst nach diesem Klick.
- 8 Tests im Claude-Adapter (ACP, SSH) schlagen auch ohne unsere Änderung fehl.

## Was offen bleibt
- Fork von paperclipai/paperclip anlegen (Vincent), dann PRs für alle vier Patches.
- Review: Paula (Plugin-Umbau), Sven (ADR 0004, Capabilities).

## Für die nächste Sitzung
- Nach einem Paperclip-Update zuerst `paperclip-patches/README.md` lesen.
