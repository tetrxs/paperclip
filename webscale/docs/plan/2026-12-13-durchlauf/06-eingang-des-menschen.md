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

## Nachtrag

Abweichungen und Entscheidungen bei der Umsetzung (14.12.):

1. **Auslöser ohne Umweg über `resolveNextActor`.** `action_needed` entsteht direkt in `classifyNotifyEvent` aus den Ereignissen, in denen ein Mensch zum nächsten Handelnden wird: Wechsel auf `blocked` mit `unblockDescriptor.owner` gleich `board` oder `{userId}`, Übergabe an das Board durch die Recovery (`recoveryOwnerType: board`), und Übergabe der Aufgabe oder ihrer Prüfstufe an einen Menschen (`assigneeUserId` neu gesetzt). Das ist dieselbe Unterscheidung wie in `resolveNextActor` (`user_owner`, Karte an Menschen, Board als Owner), aber ohne zweite Abfrage und ohne Takt. Fragekarten an Menschen bleiben bei `question_open`.
2. **`issue_blocked` wird nicht mehr erzeugt.** Eine Blockade, die ein Mensch lösen muss, ist `action_needed`; eine Blockade mit einem Agenten als Owner oder ohne Owner erzeugt keine DM mehr (Schein-Blockade). Die Art bleibt in `NOTIFY_KINDS`, damit gespeicherte Einstellungen ihre Bedeutung behalten. `action_needed` hat keinen Schalter: der Mensch ist der nächste Handelnde, ein Abschalten würde die Aufgabe still liegen lassen.
3. **Knöpfe.** Jede `action_needed`-DM trägt "Done" und "Can't do it" (`pcbn:act:<issueId>:<n>`, getrennt vom Fragekartenformat `pcbn:<interactionId>:<n>`). Ein Klick schreibt den Kommentar "Done: I did what was asked." oder "I can't do this. Please find another way." im Namen des Menschen in die Aufgabe; das weckt den Bearbeiter über den bestehenden Weg der Antworten. Nur der Empfänger der DM kann klicken. Ja/Nein-Optionen aus Descriptor oder Prüfstufe gibt es nicht, weil beide keine Optionen tragen; für Optionen bleibt die Fragekarte.
4. **Eine DM pro Sache ohne neue Spalte.** Statt eines neuen Schlüssels in `board_notify_messages` (Schemaänderung) prüft der Adapter vorhandene Zeilen: eine Fragekarte ist eine Sache (`interaction_id`), eine Blockade ist eine Sache ab `blocked_transition_at` (Zeile `action_needed` für Aufgabe und Empfänger seither). Übersteht Neustarts. Für Übergaben reicht die Entprellung im Speicher, weil die Klassifizierung nur bei einem echten Wechsel des Menschen auslöst.
5. **Zustellung statt Zeile in `resolveNextActor`.** Punkt 3 des Plans hätte `resolveNextActor` vom Vorhandensein einer Zeile abhängig gemacht. Die Prüfung am Laufende (04) läuft aber oft vor dem Versand der DM, das hätte falsche Reparaturen erzeugt. Stattdessen ist das Scheitern der Zustellung selbst das Ereignis: wirft der Versand für `action_needed`, ruft `board-notify` sofort `repairUnreachedHuman` auf, und der Vorgesetzte des Bearbeiters bekommt den Auftrag "## Task without next actor" mit dem neuen Grund `human_not_reached` (einmal pro Lücke, wie in 05). Hat der Mensch keinen Kanal verknüpft, gilt der Eingang in Paperclip als Kanal; dann gibt es keine Reparatur.
6. **Labor.** `durchlauf.mjs` hat einen simulierten Menschen: er liest die DMs des Fake-Discord und antwortet 5 s nach einer DM, die ihn zum Handeln auffordert ("Action needed" oder vorher "Blocked"), mit dem Kommentar, den vorher der Anstoß schrieb. Ein Knopfklick lässt sich ohne Discord-Gateway im Labor nicht auslösen; er ist mit einem Integrationstest über den echten Chat-Weg abgedeckt. Neuer Fall `schein`: Mia blockiert mit Emil als Owner; es darf keine DM entstehen. Im Fall `mensch` hat Lena als Vorgesetzte von Sara einen Reparaturschritt für den Fall, dass das Board nicht erreichbar ist.
7. **Befund für Schritt 07.** Im Fall `schein` wird Emil als genannter Owner zwar über `issue_unblock_requested` geweckt, der Lauf wird aber vor dem Start mit `issue_assignee_changed` abgebrochen, weil Emil nicht der Bearbeiter ist. Der genannte Owner einer Blockade kommt so nie zum Zug. Das betrifft Läufe von Nicht-Bearbeitern auf fremden Aufgaben und gehört zu 07. Der Zählfall im Labor wertet die Aufgabe als lebendig (anderer Owner), obwohl nichts passiert; auch das wird mit 07 korrigiert.
8. **Befund für Schritt 09.** `repairUnreachedHuman` meldete im Labor jedes Mal `manager_unavailable`, obwohl Lena mit dem Auftrag `human_not_reached` lief: `enqueueWakeup` gibt in diesem Moment keinen Lauf zurück. Vermutete Ursache, nicht bewiesen: der Weckruf wird zurückgestellt, weil der Lauf des Bearbeiters noch endet. Der Weckruf kommt trotzdem an (im Labor lief Lena jedes Mal), aber `handNextActorRepairToManager` meldet `unavailable`. In 06 betrifft das nur die Logzeile; in 04 könnte es eine überflüssige Board-Eskalation auslösen. Nicht in 06 geändert.
