# Design: Reiter "Live" (Version 1)

Entwurf von Lena (WEB-49) für Emil. Basis: ADR 0001 (Slot `detailTab`, API-Abruf, Polling).

- Prototyp: `docs/design/live-tab.html` im Browser öffnen. Zustand und Modus über die Leiste oben oder per URL: `live-tab.html?state=<zustand>&theme=<light|dark>`.
- Zustände: `verlauf`, `laufend`, `leer`, `laedt`, `fehler`, `langer-output`, `befehl-fehler`.
- Screenshots Hell und Dunkel: `docs/design/screenshots/<zustand>-<light|dark>.png`, dazu `verlauf-light-320.png` und `laufend-light-320.png` für 320 px Breite.

## Grundsätze

- Sieht aus wie Paperclip: nur Host-Variablen (`--background`, `--foreground`, `--card`, `--muted`, `--border`, `--input`, `--ring`, `--destructive`, `--radius`, `--patch-add-fg`, `--patch-remove-fg`, `--status-task-icon-*`, `--font-mono`). Der Block `:root`/`.dark` im Prototyp ist nur eine Kopie aus dem Host-CSS 2026.1207.0 und entfällt im Plugin. Hell und Dunkel kommen vom Host (Klasse `.dark`).
- Keine Animationen, keine Übergänge. Auf- und Zuklappen über `<details>`. Der Lade-Zustand ist statisch.
- Keine Farbe allein als Information: Status immer mit Text (Exit 0, Exit 1, "bestanden", "fehlgeschlagen"), Diff mit Vorzeichen + und −.
- Nur zwei Plugin-eigene Dinge: `--text-soft` (gedämpfter Text, 68 % Vordergrund, weil `--muted-foreground` auf `--muted` nur 4,34:1 erreicht) und `--kw` (Schlüsselwortfarbe). Beide aus Host-Variablen gemischt.
- axe (WCAG 2.2 AA): 0 Verstöße in allen 7 Zuständen, Hell und Dunkel. Kein waagerechtes Scrollen bei 320 px (Code und Ausgabe scrollen innerhalb ihrer Karte).

## Komponenten

| Komponente | Inhalt | Hinweise für die Umsetzung |
|---|---|---|
| `LiveTab` | Kopf "Läufe dieser Aufgabe (n)", Liste der Läufe, neueste zuerst, `max-width: 60rem` | Wählt den Zustand (leer, lädt, Fehler, Verlauf). Während Polling aktiv ist: `Aktualisiert vor n Sek.` als `role="status"` |
| `RunBlock` | `<details>`, Kopfzeile + Karten | Neuester Lauf und laufende Läufe offen, andere zu. Protokoll eines zugeklappten Laufs erst beim Öffnen laden (ADR: abgeschlossene Läufe einmal) |
| `RunHeader` | `<summary>`: Pfeil, Agent (Initiale + Name), Status-Badge, Startzeit, Dauer, rechts: Dateien, +/− Zeilen, Tests bestanden/fehlgeschlagen | Umbruch auf Handy: Kennzahlen in eigene Zeile. Läuft er: "Läuft seit m:ss" (Sekunden nur clientseitig weiterzählen, wenn das ruhig bleibt, sonst auf Minuten runden) und "Tests: noch keine". Keine Tests im Lauf: "keine Tests" |
| `StatusBadge` | Punkt + Text, runder Rahmen | Varianten: Abgeschlossen (grün), Fehlgeschlagen (destructive), Läuft (blau), Exit 0 / Exit n. Punkt ist Zusatz, der Text trägt die Aussage |
| `TextNote` | Zwischentext des Agenten, 2 px Linie links | Als reiner Text rendern (kein HTML). Markdown optional später mit `MarkdownBlock` |
| `FileCard` | Kopf: Aktion (Bearbeitet/Neu angelegt) + Pfad + `+n Zeilen · +n Zeichen` und `−n Zeilen · −n Zeichen`, darunter `DiffView` | Pfad bricht um (`overflow-wrap:anywhere`). Sensible Datei (ADR, Maskierung): kein Diff, Hinweis "Inhalt verborgen: sensible Datei. Nur der Pfad wird angezeigt." |
| `DiffView` | Kleiner Code-Editor, nur lesend: Hunk-Kopf, Zeilen mit zwei Nummernspalten, Vorzeichen, Code | Hunks aus `structuredPatch`. Monospace `--font-mono`, 12 px, Zeilenhöhe 20 px. Hintergrund Add/Remove aus `--patch-add-fg`/`--patch-remove-fg` mit 9 % Mischung. Fokussierbar (`tabindex=0`, `role=region`, `aria-label`), scrollt waagerecht in der Karte |
| `Highlight` | Syntaxfarben im Diff | Nur 4 Klassen: Schlüsselwort (`--kw`), String und Zahl (`--patch-add-fg`), Kommentar (`--text-soft`, kursiv), sonst Vordergrund. Highlighting wie in der Datei, nicht wie im Diff: Add/Remove nur über Hintergrund und Vorzeichen. Wenn keine Sprache erkannt wird: ohne Farbe |
| `CommandCard` | Kopf: "Befehl", Exit-Badge, Dauer. Dann `$ befehl`, `TestSummary`, optional `FailureList`, `OutputToggle` | Fehlgeschlagen (Exit ≠ 0): Rahmen und Kopf leicht in `--destructive` getönt (6 %). Läuft noch: Badge "Läuft" und Zeile "Warte auf Ergebnis. ..." |
| `TestSummary` | `✓ 24 bestanden`, `0 fehlgeschlagen`, `1 übersprungen`, Werkzeug | Fehlgeschlagen vorn und in `--patch-remove-fg` mit `✗`. Nur zeigen, wenn `detectTestSummary` etwas findet |
| `FailureList` | Pro fehlgeschlagenem Test: Datei › Name, erste Fehlermeldung (rot), Position | Nur wenn der Parser Fehler sicher erkennt. Sonst entfällt sie, die Ausgabe bleibt |
| `OutputToggle` | `<details class="out">`: "Ausgabe anzeigen (n Zeilen)", darunter `<pre>` mit `max-height: 20rem` | Standard zu bei Erfolg, offen bei Fehler und bei laufendem Befehl. Fehlerzeilen rot. `<pre>` ist fokussierbar |
| `LongOutputFooter` | Hinweis "Der Anfang ist ausgeblendet, damit die Seite bedienbar bleibt.", Schaltflächen "Weitere 1.000 Zeilen laden" und "Kopieren" | Ab 200 Zeilen nur das Ende zeigen ("letzte 200 von 12.480 Zeilen"). "Kopieren" mit `copyTextToClipboard` aus dem SDK, nur maskierter Text |
| `EmptyState` | gestrichelter Rahmen, Titel + ein Satz | "Noch keine Läufe" |
| `LoadingState` | Text "Läufe werden geladen …" als `role="status"`, `aria-busy`, 3 statische graue Platzhalterkarten | Keine Animation |
| `ErrorState` | Rahmen in `--destructive`, `role="alert"`, was passiert ist, was bleibt heil, "Erneut laden" | Bei 403 ohne Schaltfläche: "Du darfst die Läufe dieser Aufgabe nicht sehen." Bei Backoff Hinweis "Nächster Versuch automatisch in n Sek." |
| `JumpToEnd` | Schaltfläche "↓ Zum Ende springen", unten klebend | Nur bei laufendem Lauf und wenn die Person nicht am Ende ist. Kein automatisches Springen der Seite (kein Layout-Sprung) |
| `Notice` | Grauer Hinweis | Für Läufe anderer Adapter: "Dieser Lauf nutzt ein Protokollformat, das Live noch nicht anzeigt." |

## Bedienung und Barrierefreiheit

- Alles per Tastatur: `<summary>` und Schaltflächen nativ, scrollbare Bereiche mit `tabindex="0"`. Fokus: Host-Stil (`--ring`, 1 px + 3 px Halo), im Prototyp nachgebaut.
- Schaltflächen mindestens 28 px hoch (Host-Standard). Auf Touch den Klickbereich des `<summary>` nicht verkleinern.
- Kontrast: Text mindestens 4,5:1. `--status-task-icon-done` (#16a34a) taugt nur für den Punkt, nicht als Textfarbe. Für Text `--patch-add-fg`.
- Sprache `de`, Zeiten lokal formatiert ("Heute, 14:02"). Zeichenwerte und Zeilen mit Tausenderpunkt.
- Live-Änderungen nicht als Alert ansagen. Nur `role="status"` für "Aktualisiert vor ..." und beim Laden.

## Zustände

| Zustand | Auslöser |
|---|---|
| leer | Antwort von `GET /api/issues/{id}/runs` ist leer |
| lädt | erste Anfrage offen |
| fehler | Anfrage schlägt fehl (503, Netz, 403, 404). Bereits geladene Läufe bleiben sichtbar, der Hinweis erscheint darüber |
| verlauf | mehrere abgeschlossene Läufe |
| laufend | Lauf `queued`/`running`: Badge blau, Befehlskarte "Läuft", Updates per Polling |
| langer-output | Ausgabe über 200 Zeilen |
| befehl-fehler | Exit ≠ 0 oder Testfehler |

## Offene Punkte (Entscheidung Vincent)

1. ~~Zwischentexte als Linie oder Karte~~ Entschieden (Vincent, 2026-12-11): Linie.
2. Das Host-Token `--muted-foreground` erreicht auf `--muted` 4,34:1 und verfehlt AA knapp. Der Entwurf weicht mit `--text-soft` aus. Optional als Hinweis an Paperclip.
3. ~~Syntax-Highlighting~~ Umgesetzt als kleine eigene Zerlegung ohne Bibliothek (`src/ui/components/highlight.ts`), 4 Farben wie im Entwurf.
