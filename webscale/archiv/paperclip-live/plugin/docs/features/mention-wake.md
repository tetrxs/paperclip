# Modul `mention-wake`: Erwähnungen wecken Agenten

Wer in einem Kommentar einen Agenten erwähnt, bekommt eine Antwort. Das Modul weckt den erwähnten Agenten mit einem Prompt, der auf die Aufgabe zeigt. Der Agent liest die Aufgabe und antwortet dort.

Entscheidungen und Capabilities: `docs/adr/0002-erwaehnungen-wecken-agenten.md`.

## So erwähnt man

- Paperclip-Format `[@Sven](agent://<id>)`, in der Oberfläche als Chip. Funktioniert immer.
- `@Sven` im Klartext. Funktioniert, wenn der Name in der Firma eindeutig ist.

Keine Wirkung haben Erwähnungen in Code (`` `@Sven` ``, Codeblöcke), in E-Mail-Adressen (`team@Sven.de`), in Pfaden und als Teil längerer Wörter (`@Svenja`).

## Wer nicht geweckt wird

- der Autor selbst
- der Inhaber der Aufgabe, weil Paperclip ihn bei jedem Kommentar ohnehin weckt
- pausierte, beendete oder noch nicht freigegebene Agenten
- derselbe Agent in derselben Aufgabe innerhalb von 10 Minuten
- ab dem 7. Weckruf pro Aufgabe und Stunde; dann schreibt das Modul einmal einen Hinweis mit `[Erwähnungs-Wecker]`

Grenzen ändern: `DEFAULT_LIMITS` in `src/features/mention-wake/policy.ts`.

## Aufbau

| Datei | Inhalt | Paperclip-Abhängigkeit |
|---|---|---|
| `parse.ts` | Erwähnungen finden | keine |
| `policy.ts` | wer geweckt wird, Grenzen | keine |
| `prompt.ts` | Prompt und Hinweistext | keine |
| `history.ts` | Verlauf pro Aufgabe im Speicher | keine |
| `handler.ts` | Ereignis verarbeiten, wecken | `ctx` |
| `index.ts` | Modul, Capabilities, Registrierung | `ctx` |

Der Prompt beginnt immer mit `[Erwaehnung] issue=<id>`. Die Zeile ist maschinenlesbar und bleibt ASCII.

## Bekannte Grenzen

- Ein Neustart des Workers setzt Abkühlzeit und Obergrenze zurück (ADR 0002, Entscheidung 4).
- Auf einer Paperclip-Instanz ohne den Fix "eigener Lauf pro agents.invoke" gehen Erwähnungen an beschäftigte Agenten verloren.
- Eine Erwähnung in einem bearbeiteten Kommentar weckt niemanden, nur neue Kommentare zählen.

## Prüfen

```bash
pnpm test -- tests/features/mention-wake
```

Abnahme auf einer Wegwerf-Instanz: Kommentar "@Sven bitte melden" in einer Aufgabe, die Emil gehört. Erwartet: Sven antwortet innerhalb weniger Sekunden als Kommentar, Emil wird nicht doppelt geweckt.
