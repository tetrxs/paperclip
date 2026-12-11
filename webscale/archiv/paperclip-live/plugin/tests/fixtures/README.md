# Fixtures für den Reiter "Live"

Erzeugt mit `node tests/fixtures/build-fixtures.mjs`. Nach einer Änderung am Skript neu erzeugen und beide Dateien committen.

## Herkunft

Abweichung vom Plan (Aufgabe 0, Schritte 1 und 2): Die Fixtures sind keine gekürzten echten Protokolle, sondern im echten Format nachgebaut. So kann kein echter Wert ins Repo gelangen. Das Format wurde am 11.12.2026 auf der Instanz gemessen, nur Feldnamen und Typen, keine Inhalte (Skripte unter `/usr/local/lib/paperclip-patch/logshape*.py` auf dem Server):

- Datensatz: `{ ts, attemptId, stream, chunk, seq }`, `stream` fast immer `stdout`, selten `stderr`.
- `chunk` ist Claude stream-json. Ein Datensatz enthält bis zu 64 KB. Gemessen über 150 Läufe: 543 Datensätze mit mehreren Zeilen, 139 enden mitten in einer Zeile. Der Parser puffert deshalb pro Stream über Datensätze hinweg.
- Werkzeuge über 80 Läufe: Bash 1713, Read 66, Write 31, Edit 6. Agenten ändern Dateien meist per Bash.
- Bash liefert `tool_use_result.bashEditDiff.files[]` mit `filePath`, `hunks` (Format wie `structuredPatch`), optional `created` oder `deleted`. Daraus entstehen Datei-Karten auch für Bash.
- Edit und Write liefern `tool_use_result.structuredPatch`. Bei neuen Dateien ist es leer, dann zählt `content`.

## Exit-Status (Plan, Aufgabe 0, Schritt 5)

- Fehler: `tool_result.is_error = true`, `content` beginnt mit `Exit code N`. Daraus `exitCode = N`.
- Erfolg: `is_error = false`, `exitCode = 0`.
- `returnCodeInterpretation` (zum Beispiel "No matches found" bei grep): kein Fehler, Exit-Status 1, Status "done".
- `hiddenRunFailure: "tests"`: Tests sind fehlgeschlagen, auch wenn der Befehl selbst mit 0 endet.
- `tool_result` ohne `Exit code`, aber `is_error = true` (zum Beispiel `<tool_use_error>`): Exit-Status unbekannt, Status "error".

## Dateien

| Datei | Inhalt |
|---|---|
| `claude-edit-write.ndjson` | Edit mit `structuredPatch`, Write einer neuen Datei, Bash mit `bashEditDiff` (eine geänderte, eine neue Datei), `thinking`, Read, Zwischentexte |
| `claude-bash-tests.ndjson` | vitest bestanden, playwright fehlgeschlagen (Exit 1, `hiddenRunFailure`), grep ohne Treffer, Lint mit Exit 2 |
| `claude-running.ndjson` | laufender Lauf: letzter `tool_use` ohne `tool_result`, letzte Zeile abgeschnitten |
| `secrets.ndjson` | jede Maskierungsregel aus ADR 0001 in Befehl, Ausgabe, Write-Inhalt, Edit-Diff, `bashEditDiff` und Zwischentext |
| `secrets.json` | alle erfundenen Secret-Werte aus `secrets.ndjson`, für den Leck-Test |
| `other-adapter.ndjson` | Lauf ohne Claude stream-json |

Reviewer für Maskierung: Sven.
