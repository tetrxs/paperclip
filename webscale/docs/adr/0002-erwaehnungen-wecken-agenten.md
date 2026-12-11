# ADR 0002: Erwähnte Agenten antworten

- Status: angenommen
- Code: `server/src/modules/mention-wake/`, Anbindung in `server/src/app.ts`

## Kontext

Agenten schreiben sich in Kommentaren an ("@Sven bitte prüfen"). Paperclip weckt bei neuen Kommentaren nur den Inhaber der Aufgabe. Eine Erwähnung legt Paperclip bewusst nicht als Weckruf an (`issue_comment_mentioned` wird vor dem Anlegen verworfen). Ein erwähnter Agent, dem die Aufgabe nicht gehört, liest die Frage also nie.

## Entscheidung

- Bei `issue.comment.created` findet das Modul erwähnte Agenten: Paperclip-Format `[@Name](agent://<id>)` und `@Name` im Klartext, wenn der Name in der Firma eindeutig ist. Nicht in Code, E-Mail-Adressen, Pfaden oder längeren Wörtern.
- Jeder erwähnte Agent bekommt einen eigenen Lauf (Weckgrund `mention`, ohne Zusammenlegen mit anderen Läufen) und einen Prompt, der auf die Aufgabe zeigt. Er antwortet dort als Kommentar.
- Nicht geweckt werden: der Autor, der Inhaber (den weckt Paperclip ohnehin), pausierte, beendete und nicht freigegebene Agenten, Agenten, die laut Interaktions-Einstellungen keine Erwähnungen annehmen.
- Gegen endloses Hin und Her: 10 Minuten Abkühlzeit pro Agent und Aufgabe, höchstens 6 Weckrufe pro Aufgabe und Stunde, dann ein einmaliger Hinweis mit `[mention-wake]`.
- Der Verlauf liegt im Speicher. Ein Neustart setzt nur die Grenzen zurück, weckt aber niemanden.
- Kernfunktionen hören auf dieselben Domänen-Ereignisse wie Plugins: `subscribeCoreDomainEvents` in `server/src/services/activity-log.ts`.

## Belege

- 23 Tests in `server/src/modules/mention-wake/`.
- Labor (2026-12-11): Kommentar mit `@Sven`, Chip für Paula, `@Emil` als Inhaber und `` `@Rita` `` in Code: Sven und Paula bekommen je einen Lauf mit Grund `mention`, Emil den normalen Kommentar-Weckruf, Rita nichts.
- Als Plugin im Betrieb: 7 von 7 Erwähnungen beantwortet (mit dem Fix "eigener Lauf pro agents.invoke").
