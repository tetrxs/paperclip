# ADR 0002: Feature-Module im Worker und Erwähnungen, die Agenten wecken

- Status: vorgeschlagen (Review Paula und Sven)
- Datum: 2026-12-10
- Ziel: Paperclip 2026.1207.0, `@paperclipai/plugin-sdk` 2026.1207.0
- Ergänzt: ADR 0001 (gilt unverändert für den Reiter "Live")
- Belege: Laborbericht vom 10.12.2026 (Messwerte unten), Tests in `tests/features/`

## Kontext

Agenten schreiben sich in Kommentaren gegenseitig an, etwa "@Sven bitte prüfen". Paperclip weckt bei einer Erwähnung niemanden. Das ist Absicht: Paperclip weckt nur den Inhaber einer Aufgabe bei neuen Kommentaren, dazu Prüfer bei Prüfstufen und Eltern, wenn Unteraufgaben fertig sind. `findMentionedAgentIds` existiert im Server, wird aber nicht zum Wecken genutzt. Ein erwähnter Agent, dem die Aufgabe nicht gehört, liest die Frage also nie.

Wir wollen, dass Agenten aufeinander antworten. Das ist eine Erweiterung, kein Fehler von Paperclip. Sie gehört deshalb in unser Plugin und nicht in einen Patch.

Das Plugin soll außerdem dauerhaft wachsen (siehe Roadmap in `CLAUDE.md`). Dafür braucht der Worker eine feste Struktur, in die neue Funktionen andocken.

## Entscheidung 1: Feature-Module unter `src/features/`

Jede Worker-Funktion ist ein Modul `src/features/<id>/` mit einem `WorkerFeature` aus `src/features/types.ts`:

- `id`: gleich dem Ordnernamen
- `capabilities`: was das Modul vom Host braucht
- `setup(ctx)`: registriert die Handler

`src/features/index.ts` listet alle Module. Das Manifest übernimmt deren Capabilities (`workerFeatureCapabilities()`), der Worker ruft `setup` aller Module auf. Ein Test prüft die Liste.

Begründung: Jede Capability ist einer Funktion zugeordnet und im Review sichtbar. Module teilen keinen Zustand. Eine Funktion lässt sich entfernen, indem man ihren Eintrag aus der Liste nimmt. Fachlogik steht in reinen Dateien ohne Paperclip-Abhängigkeit und ist einzeln testbar.

Der Reiter "Live" bleibt, wo er ist (`src/ui/`), weil er nur aus UI besteht und keinen Worker braucht (ADR 0001).

## Entscheidung 2: Modul `mention-wake`

Bei `issue.comment.created` liest das Modul den Kommentar, findet erwähnte Agenten und weckt sie mit `ctx.agents.invoke` und einem Prompt, der auf die Aufgabe verweist. Der Agent antwortet dort selbst als Kommentar.

Erkannt werden:

- das Paperclip-Format `[@Name](agent://<uuid>)` (Chip in der Oberfläche)
- `@Name` im Klartext, nur bei eindeutigen Namen, nicht in Code, E-Mail-Adressen, Pfaden oder längeren Wörtern

Nicht geweckt werden:

| Fall | Grund |
|---|---|
| Autor erwähnt sich selbst | sinnlos |
| Inhaber der Aufgabe | Paperclip weckt ihn bei jedem Kommentar schon selbst |
| Agent pausiert, beendet, wartet auf Freigabe | kann nicht laufen |
| derselbe Agent in derselben Aufgabe innerhalb von 10 Minuten | Abkühlzeit gegen Ping-Pong |
| mehr als 6 Weckrufe pro Aufgabe und Stunde | Obergrenze gegen Schleifen; einmal ein Hinweis-Kommentar |

## Entscheidung 3: Das Modul schreibt, der Reiter "Live" bleibt lesend

ADR 0001 sagt, das Plugin speichert und schreibt nichts. Das gilt weiter für den Reiter "Live". Das Modul `mention-wake` schreibt bewusst, aber eng begrenzt:

- Es startet Läufe über `agents.invoke`. Paperclip prüft dabei die Rechte zwischen Agenten (`assertAgentInteraction`) wie bei einer Zuweisung.
- Es schreibt höchstens einen Hinweis-Kommentar pro Aufgabe, wenn die Obergrenze greift. Der Kommentar trägt die Markierung `[Erwähnungs-Wecker]` und löst selbst nie etwas aus.
- Es ändert nie Status, Zuständigkeit oder Inhalte einer Aufgabe.

### Capabilities

| Capability | Wofür |
|---|---|
| `events.subscribe` | `issue.comment.created` empfangen |
| `issues.read` | Inhaber, Kennung und Titel der Aufgabe |
| `issue.comments.read` | vollen Kommentartext lesen (das Ereignis enthält nur einen Auszug) |
| `agents.read` | Namen und Status der Agenten |
| `agents.invoke` | erwähnten Agenten wecken |
| `issue.comments.create` | einmaliger Hinweis bei der Obergrenze |

Bewusst nicht angefordert: `issues.update`, `issues.wakeup` (weckt nur den Inhaber), `plugin.state.*`, `http.outbound`.

## Entscheidung 4: Verlauf im Speicher

Abkühlzeit und Obergrenze merkt sich das Modul im Speicher des Workers (`WakeHistory`). Ein Neustart des Workers setzt sie zurück. Das weckt niemanden von selbst, es erlaubt nur die nächste Erwähnung früher. `plugin.state` wäre dauerhaft, kostet aber zwei Capabilities und Schreibzugriffe bei jedem Weckruf. Wenn sich Schleifen über Neustarts zeigen, ziehen wir um.

## Abhängigkeit von Paperclip

Ohne einen Fix in Paperclip gehen Erwähnungen verloren: `agents.invoke` hängte einen zweiten Weckruf an denselben Agenten an dessen laufenden Lauf an, der Prompt kam nie an. Fix: eigener Lauf pro `agents.invoke` (`allowRunCoalescing: false`), auf unserer Instanz seit 10.12.2026 eingespielt, als Pull Request an Paperclip vorgeschlagen. Auf einer Instanz ohne Fix funktioniert das Modul, verliert aber Erwähnungen an beschäftigte Agenten.

## Messwerte (Labor, gleiche Paperclip-Version)

| | ohne Modul | Modul ohne Fix | Modul mit Fix |
|---|---|---|---|
| beantwortete Erwähnungen | 0/7 | 4/7 | 7/7 |
| fälschlich geweckt | 0 | 0 | 0 |
| Median bis zur Antwort | entfällt | 4,1 s | 4,0 s |

Randfälle, alle korrekt: Klartext, Kleinschreibung, Chip-Format, zwei Agenten in einem Kommentar, Inhaber erwähnt, Erwähnung in Code, E-Mail-Adresse, Wortteil. Zwei Agenten, die sich gegenseitig erwähnen, hören nach einer Runde auf.

## Verworfene Alternativen

| Alternative | Warum nicht |
|---|---|
| Patch in Paperclip, der bei Erwähnungen weckt | Paperclip hat das bewusst nicht gebaut. Ein Patch fiele bei jedem Update weg. |
| Eigenes Plugin nur für Erwähnungen | Zwei Plugins, zwei Builds, zwei Installationen. Feature-Module halten das in einem Plugin getrennt. |
| `issues.requestWakeup` | Weckt nur den Inhaber, nicht den erwähnten Agenten. |
| Erwähnte Agenten zu Inhabern machen | Verändert die Zuständigkeit. Genau das soll eine Rückfrage nicht tun. |
