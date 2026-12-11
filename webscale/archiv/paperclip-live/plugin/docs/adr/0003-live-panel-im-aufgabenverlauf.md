# ADR 0003: Live-Panel im Aufgabenverlauf, Datei-Karten aus Bash, Grenzen von Kanban als Standard

- Status: vorgeschlagen (Review Paula, Lena und Sven)
- Datum: 2026-12-11
- Ergänzt: ADR 0001 (Entscheidungen 2 und 4)
- Belege: Abnahme auf der Laborinstanz (Paperclip 2026.1207.0, gleiche Version wie Produktion), Screenshots in `docs/acceptance/`

## Kontext

Bei der Abnahme (Plan, Aufgabe 8) zeigten sich drei Dinge, die ADR 0001 noch nicht kannte:

1. Die Standard-Aufgabenseite von Paperclip 2026.1207.0 ist eine Chat-Ansicht. Die Reiterleiste ist dort ausgeblendet (`IssueDetail.tsx`: `taskChatShellEnabled`, Reiter nur mit der experimentellen Einstellung `enableClassicTaskInterface`). Ein `detailTab` ist in der Standardansicht also unsichtbar.
2. Agenten ändern Dateien fast immer per Bash (gemessen über 80 Läufe: Bash 1713, Write 31, Edit 6). Claude Code meldet diese Änderungen in `tool_use_result.bashEditDiff.files[]` mit Hunks im Format von `structuredPatch`.
3. Die neue Aufgabenübersicht (`CoordinatorTaskViews`, Standard in dieser Version) speichert die Wahl zwischen Liste und Board nicht (`useState("list")` in `CoordinatorTasks.tsx`). Projekt-Aufgabenlisten nutzen weiter `IssuesList` mit dem gespeicherten Schlüssel.

## Entscheidung 1: Zusätzliches Panel im Slot `taskDetailView`

Neben dem Reiter gibt es ein Panel `live-panel` im Slot `taskDetailView`. Paperclip zeigt diesen Slot in der Chat-Ansicht oben im Verlauf (`pluginOutletsBlock` im `taskChatThreadHeader`).

- Zugeklappt ist es eine Zeile: "Live", Punkt, und entweder "Emil arbeitet seit 2:14 Min." oder "3 Läufe · zuletzt Paula: fehlgeschlagen, Heute, 00:53". Dafür reicht `GET /api/issues/{id}/runs`, kein Protokoll.
- Aufgeklappt zeigt es dieselben Lauf-Blöcke wie der Reiter, in einem Bereich mit höchstens 55 % der Fensterhöhe, der in sich scrollt. Protokolle laden erst beim Aufklappen.
- Läuft ein Agent, klappt das Panel von selbst auf, solange die Person es nicht bewusst zugeklappt hat. Die eigene Wahl merkt sich der Browser (`paperclip-live:panel-open`).
- Der Reiter bleibt für die klassische Ansicht.

Begründung: ADR 0001 hatte `taskDetailView` verworfen, weil es jede Aufgabe verlängert. Zugeklappt kostet das Panel eine Zeile. Ohne Panel sähe in der Standardansicht niemand etwas vom Plugin.

Capability: keine neue. `taskDetailView` und `detailTab` brauchen beide `ui.detailTab.register`.

## Entscheidung 2: Datei-Karten auch aus Bash

Der Parser macht aus jedem Eintrag in `bashEditDiff.files[]` eine Datei-Karte direkt nach der Befehl-Karte (`tool: "Bash"`, `commandId`, Aktion aus `created`/`deleted`). Die Karte trägt den Hinweis "Geändert per Befehl". Für sensible Pfade gilt dieselbe Regel wie bei Edit und Write: nur der Pfad.

## Entscheidung 3: Kanban als Standard nur, wo Paperclip die Ansicht speichert

K1 bleibt wie in ADR 0001 beschrieben (nur schreiben, wenn nichts gespeichert ist, nie überschreiben). Wirkung in 2026.1207.0:

| Liste | Wirkung |
|---|---|
| Aufgaben eines Projekts | Board als Standard, geprüft im Labor |
| klassische Aufgabenseite (`OrganizationIssues`) | Board als Standard |
| neue Aufgabenübersicht (`CoordinatorTaskViews`) | keine, Paperclip speichert dort keine Ansicht |

Für die neue Übersicht bleibt nur Paperclip selbst: Die Ansicht dort zu speichern wie in den anderen Listen wäre eine kleine Änderung in Paperclip und gehört als Vorschlag dorthin (K3). Das Plugin klickt nicht in Paperclips Oberfläche herum.

## Weitere Abweichungen vom Plan

- Fixtures sind im echten Format nachgebaut statt aus echten Läufen gekürzt (`tests/fixtures/README.md`).
- Ein Protokoll-Datensatz kann mehrere stream-json-Zeilen oder nur einen Teil enthalten (bis 64 KB). Der Parser puffert pro Stream.
- Echte Protokolle beginnen mit Textzeilen von Paperclip ("[paperclip] ..."). Der Parser überspringt alles, was kein stream-json ist.
- Browser-Test gegen eine Testseite mit den echten Komponenten statt gegen `pnpm dev:ui`, weil der Dev-Server keinen Host-Kontext liefert.
