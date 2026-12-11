# Übergabe 2026-12-10: UI-Entwurf Reiter "Live" (WEB-49)

## Was gemacht wurde
- Prototyp `docs/design/live-tab.html` mit 7 Zuständen, Hell und Dunkel, Screenshots in `docs/design/screenshots/`, Komponentenbeschreibung in `docs/design/README.md`.
- Tokens aus dem Host-CSS (Paperclip 2026.1207.0) übernommen. axe: 0 Verstöße, kein waagerechtes Scrollen bei 320 px.

## Was aufgefallen ist
- Host-Token `--muted-foreground` auf `--muted` nur 4,34:1. Entwurf nutzt lokal `--text-soft`.
- `--status-task-icon-done` taugt nicht als Textfarbe (3,3:1), Text mit `--patch-add-fg`.

## Was offen bleibt
- Syntax-Highlighting: eigene Zerlegung oder Bibliothek (Emil mit Cheff).
- Zwischentext als Linie oder Karte (Vincent, Empfehlung Linie).
- Nicht geprüft im echten Host, nur im Prototyp. Nach dem Bau Abgleich mit Screenshots.

## Für die nächste Sitzung
- Emil baut Aufgabe 6 des Plans nach `docs/design/README.md`. Lena prüft danach im Host.
