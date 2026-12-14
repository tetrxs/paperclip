# 06 Eingang des Menschen

## Was

Liefert `resolveNextActor` einen Menschen, bekommt er genau eine DM pro Sache über `board-notify`, mit Antwortknöpfen, wo es eine Auswahl gibt. Erst nach erfolgreicher Zustellung gilt er als erreichbar und damit als gültiger Handelnder; scheitert die Zustellung, ist die Aufgabe ohne Handelnden (Reparatur nach 04). "Blocked"-DMs gehen nur noch raus, wenn der Mensch selbst zuständig ist.

## Beleg

Prüfung durch Vincent und das Recht der GitHub-App standen nur in Kommentaren und wurden nie zugestellt. Gleichzeitig gingen "blocked"-DMs für Schein-Blockaden raus.

## Referenzen

- `server/src/modules/board-notify/domain/classify.ts` `classifyNotifyEvent` (`issue_blocked`, `question_open`, Rest).
- `server/src/modules/board-notify/application/use-cases.ts` `createHandleNotifyEvent`, `deliver`; Entprellung im Speicher (10 min).
- `server/src/modules/board-notify/domain/answers.ts` `encodeAnswerButton`, `application/answers.ts` `createHandleAnswers`.
- `server/src/modules/board-notify/adapters/discord.ts` `sendDiscordDirectMessage`; Tabelle `board_notify_messages` (`packages/db/src/schema/board_notify_messages.ts`).
- Labor: `webscale/lab/fake-discord.mjs`, `webscale/lab/discord-link.mjs`, `webscale/lab/messagecheck.mjs`.

## Wie entwickeln

1. Neue Art `action_needed` in `classify.ts`, ausgelöst vom Modul aus 05, wenn `resolveNextActor` einen Menschen liefert. Inhalt: was zu tun ist (aus Descriptor, Karte oder Prüfstufe), Link, Knöpfe für Ja/Nein oder Optionen.
2. Eine DM pro Sache: Schlüssel aus Aufgabe und Sache, gespeichert in `board_notify_messages` (übersteht Neustart), statt Entprellung im Speicher.
3. `resolveNextActor` zählt einen Menschen erst als gültig, wenn eine Zeile in `board_notify_messages` für diese Sache existiert.
4. `issue_blocked` nur, wenn der Owner der Empfänger ist.

## Wie prüfen

- Unit-Tests für die Klassifizierung.
- Labor mit `fake-discord.mjs`: Menschenaktion kommt als DM mit Knöpfen, Antwort per Knopf landet in der Aufgabe und weckt den Bearbeiter; Schein-Blockade erzeugt keine DM.
- Labor `durchlauf`, Fall "Menschenaktion": Totzeit und Eingriffe.
