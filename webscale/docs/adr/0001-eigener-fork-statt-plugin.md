# ADR 0001: Eigener Fork statt Plugin und Patch-Dateien

- Status: angenommen (Vincent, 2026-12-11)
- Ersetzt: ADR 0001 bis 0004 im früheren Repo `tetrxs/paperclip-live`

## Kontext

Wir betreiben Paperclip 2026.1207.0 rund um die Uhr. Bei der Arbeit damit sind uns Fehler und Lücken aufgefallen. Zuerst haben wir sie getrennt gelöst: zwei Fixes als Änderung an der installierten Datei, eine Oberfläche als Plugin "Live", Erwähnungen als Plugin-Modul.

Dabei zeigte sich:

- Ein Plugin kommt nicht in den Chatverlauf einer Aufgabe. Code- und Befehlsboxen im Chat gehen nur im Kern.
- Die neue Aufgabenübersicht speichert Liste oder Board nicht. Ein Plugin kann dort keinen Standard setzen.
- Patch-Dateien neben einem Plugin sind schwer zu überblicken und zu testen.

## Entscheidung

1. Wir entwickeln in einem eigenen Fork: `tetrxs/paperclip`. Der Arbeitszweig `webscale/2026.1207` ist Paperclip 2026.1207.0 (Commit in `webscale/BASE_COMMIT`) plus unsere Änderungen als normale Commits.
2. Wir nutzen keine Plugins mehr. Alles, was das Plugin konnte, ist im Kern (Erwähnungen: ADR 0002).
3. Fehlerbehebungen, die allen nützen, schlagen wir zusätzlich bei Paperclip vor (`webscale/CHANGES.md`).
4. Auf den Server kommt nur, was sich gegenüber dem installierten Paket ändert: die geänderten Server-Dateien und die neu gebaute Oberfläche (`webscale/ops/`).

## Folgen

- Ein Ort für Code, Tests, Doku und Betrieb.
- Ein Paperclip-Update heißt: neuen Stand von Paperclip holen, unsere Commits darauf setzen, testen, bauen. Je mehr bei Paperclip landet, desto kleiner wird unser Unterschied.
- Wir tragen die Verantwortung für unsere Änderungen selbst, Paperclip unterstützt diesen Stand nicht.
