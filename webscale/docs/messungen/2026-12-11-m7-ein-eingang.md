# Messung M7: Ein Eingang für alles (2026-12-11)

## Frage
Steht alles, was einen Menschen braucht, an einem Ort, ohne doppelte Zeilen und ohne dass der Zähler durch reine Meldungen aufgebläht wird?

## Was vorher schon da war
Freigaben standen bereits im Eingang (`/decisions`) als Karten mit Approve, Reject und Revision direkt auf der Karte. Fragen der Agenten und Probleme, die eine Aufgabe blockieren, ebenfalls. Erledigte Freigaben erscheinen in der Entscheidungshistorie. Doppelt war nur die eigene Zeile "Approvals" in der Seitenleiste mit eigener Liste.

Gefehlt haben die Ergebnis- und Problem-Meldungen der Agenten aus G2 (`messageKind` result und problem). Sie standen nur im Verlauf der jeweiligen Aufgabe.

## Was gebaut ist
- Die Zeile "Approvals" in der Seitenleiste ist weg. Es gibt einen Zähler: den am Eingang.
- `/approvals/pending` und `/approvals/all` führen im Coordinator in den Eingang (`ui/src/pages/ApprovalsListRoute.tsx`). Die klassische Oberfläche behält ihre Liste. Einzelne Freigaben (`/approvals/:id`) bleiben erreichbar; der Weg zurück heißt dort jetzt "Inbox".
- Neuer Abschnitt im Eingang: "From your agents". Pro Aufgabe die letzte Ergebnis- oder Problem-Meldung, im selben Kartenstil wie die Entscheidungen, mit Agent, Zeit, Auszug, Aufgabe, "Open task" und "Dismiss". Probleme an erledigten oder abgebrochenen Aufgaben fallen weg. Zeitfenster 7 Tage, höchstens 20 Karten.
- Diese Karten zählen nicht im Zähler am Eingang, denn sie verlangen keine Entscheidung.
- "Dismiss" blendet die Karte aus, bis der Agent an derselben Aufgabe wieder etwas meldet. Dafür nutzt der Server die vorhandenen Inbox-Dismissals mit dem Schlüssel `update:<Aufgabe>` und der Id der letzten Meldung als Fingerabdruck.
- Server: `server/src/services/agent-updates.ts`, Route `GET /companies/:id/agent-updates` in `server/src/routes/agent-updates.ts`. Keine Änderung an Schema oder Daten.

## Aufbau
Labor wie immer. `webscale/lab/inboxcheck.mjs --seed N` legt Aufgaben für Paul an, die eine Freigabe anfordern. Das Skript vergleicht offene Freigaben mit dem Eingang, zählt die Einträge der Seitenleiste, die Karten "From your agents" und prüft, wohin die alte Freigabeliste führt. Die Meldungen stammen aus den G2-Szenarien (`agentchat.mjs`).

## Vorher und nachher

| | Vorher | Nachher |
|---|---|---|
| Orte, an denen eine offene Freigabe steht | 2 (Inbox und Approvals) | 1 (Inbox) |
| Einträge mit Zähler in der Seitenleiste | 2 (Inbox, Approvals) | 1 (Inbox) |
| `/approvals/pending` landet auf | eigener Liste | `/LAB/decisions` |
| Ergebnis- und Problem-Meldungen im Eingang | 0 | 3 (alle aus dem Labor) |
| Zähler am Eingang durch Meldungen erhöht | | nein |
| Freigaben nur unter Approvals | 0 | 0 |
| Konsolenfehler (1440 px und 390 px) | 0 | 0 |

## Tests
- `server/src/__tests__/agent-updates.test.ts` (neu, echte Datenbank): letzte Meldung pro Aufgabe, neueste zuerst; Status-Meldungen, normale Kommentare, Probleme an abgeschlossenen Aufgaben und Meldungen älter als 7 Tage fallen weg; Dismiss über die Route blendet aus, eine neue Meldung bringt die Karte zurück. Ohne die Änderung an `inbox-dismissals.ts` rot.
- `server/src/__tests__/inbox-dismissals.test.ts` mitgelaufen: 13 Tests grün.
- `ui/src/components/coordinator/AgentUpdateCard.test.tsx` (neu): Kartenstil, Agent, Auszug, Aufgabe, Knöpfe, Überschrift nach Inhalt.
- `ui/src/lib/coordinator-navigation.test.ts`: Freigabelisten führen im Coordinator in den Eingang, klassisch nicht.
- Mitgelaufen: 10 UI-Testdateien, 303 Tests grün. UI-Typecheck ohne Fehler.

## Screenshots
`/home/lab/shots/m7-{light,dark}-{desktop,narrow}.png`: Eingang mit dem Abschnitt "From your agents". Keine Konsolenfehler.

## Offen
- Der Auszug ist die ersten 120 Zeichen der Meldung, so wie das Aktivitätsprotokoll sie speichert.
- In der klassischen Oberfläche bleibt die Zeile "Approvals" bewusst stehen.
