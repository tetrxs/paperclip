# Konzept G2: Gespräch statt Funkstille

Stand 2026-12-11. Entwurf zur Freigabe durch Vincent, noch kein Code.

## Ziel

Agenten schreiben von sich aus, wenn es angebracht ist: an Menschen über Discord und an andere Agenten, während einer Aufgabe. Ergebnisse, Fragen mit Antwortmöglichkeiten, Probleme, kurze Lageberichte. Das läuft über Ereignisse (fertig, blockiert, Frage offen, Meilenstein), nicht über Abfragen im Sekundentakt. Antworten fließen zurück in die Aufgabe und wecken den Agenten. Das ist eine allgemeine Fähigkeit, ohne Sonderregeln für einen Agenten oder eine Sparte.

## Was Paperclip schon kann (geprüft im Code)

| Baustein | Wo | Was er tut | Lücke für G2 |
|---|---|---|---|
| Fragekarten (Interactions) | `packages/shared/src/constants.ts` (`ask_user_questions`, `request_confirmation`, …), `server/src/services/issue-thread-interactions.ts` | Agent stellt Fragen mit Optionen an einen Menschen (`addresseeUserId`) oder Agenten (`addresseeAgentId`); die Antwort weckt den Zuständigen (`queueResolvedInteractionContinuationWakeup`) | erscheint nur in der Aufgabe und in einem Chat, der an die Aufgabe gebunden ist; nicht als persönliche Nachricht an den Verantwortlichen |
| Fragekarten in Discord, Slack, Teams, Telegram | `chat-interaction-publications.ts`, `chat-discord-question-forms.ts` | Fragen erscheinen dort als echte Formulare, Antworten wecken den Agenten | nur wo eine Unterhaltung an die Aufgabe gebunden ist |
| Benachrichtigungen (K7, unser Fork) | `server/src/modules/board-notify/` | Discord-DM bei Freigabe nötig, blockiert, erledigt, Lauf fehlgeschlagen | nur Discord, nur 4 feste Anlässe, nur in eine Richtung, der Agent entscheidet nichts |
| Chat-Nachricht vom Agenten | `POST /api/agents/me/chat/messages`, Werkzeug `send_chat_message` | Agent schreibt in "Chat with <Agent>" des Verantwortlichen | Antwort landet im Chat, nicht in der Aufgabe, und weckt niemanden |
| Erwähnungen (unser Fork) | `server/src/modules/mention-wake/` | @Agent in einem Kommentar weckt den Agenten, mit Abkühlzeit und Obergrenze | einziger Weg zwischen Agenten außer Fragekarten |
| Ereignisse | `subscribeCoreDomainEvents` in `activity-log.ts` | `issue.updated`, `issue.comment.created`, `approval.created`, `agent.run.failed` und mehr | kein Ereignis für "Frage offen" oder "Meilenstein" |
| Kanäle der Menschen | `chat_identity_links`, `user_notification_preferences` (K7) | Verknüpfung Mensch zu Discord-Konto; Schalter je Anlass | kein bevorzugter Kanal, keine Ruhezeiten |
| Anleitung an die Agenten | `skills/paperclip/SKILL.md` | Fortschritt kommentieren, Fragen als Karte stellen | nichts dazu, wann man von sich aus berichtet. Zeile 120 sagt noch, Erwähnungen wecken nicht, das stimmt in unserem Fork nicht mehr |

Fazit: Die Bausteine sind fast alle da. Es fehlt eine Schicht, die eine Nachricht eines Agenten an den richtigen Menschen über dessen Kanal bringt und die Antwort in die Aufgabe zurückführt.

## Vorschlag

### 1. Eine Nachrichtenart für Agenten
Ein Werkzeug und eine Route `POST /api/issues/:id/messages` für Agenten im Lauf mit:
- `kind`: `result`, `question`, `problem`, `status`.
- `to`: `responsible` (Verantwortlicher der Aufgabe oder Firma), ein Mensch, ein Agent oder `assignee` einer anderen Aufgabe.
- `text` (kurz) und bei `question` die Antwortmöglichkeiten.

Paperclip legt dafür nichts Neues an, sondern nutzt, was es gibt: Eine Frage wird eine Fragekarte (`ask_user_questions`), alles andere ein Kommentar mit einem Vermerk in den Metadaten. Damit steht alles in der Aufgabe, und die bestehende Oberfläche zeigt es.

### 2. Zustellung über den Kanal des Menschen
- `board-notify` wird zur allgemeinen Zustellung: neue Anlässe `agent_message` und `question_open`, ausgelöst durch die Ereignisse oben. Neues Ereignis `issue.interaction.created` in der Liste der Ereignisse (eine Zeile in `ACTIVITY_ACTION_TO_PLUGIN_EVENT`).
- Kanal ist die Discord-DM (gibt es). Mail und Chat in Paperclip sind gestrichen (siehe Entscheidung unten). Ruhezeiten und ein bevorzugter Kanal sind zurückgestellt.
- Bündeln statt fluten: Höchstens eine Nachricht pro Aufgabe und Mensch in 10 Minuten, außer Fragen und Problemen. Lageberichte werden zu einer Nachricht zusammengefasst.

### 3. Antworten fließen zurück
- Discord: Eine Antwort auf die DM (Reply) oder ein Klick auf eine Option geht als Kommentar oder Antwort der Fragekarte in die Aufgabe. Das weckt den Agenten über den vorhandenen Weg (`issue_commented`, Antwort auf Interaction). Grundlage ist die vorhandene Discord-Anbindung, die schon Formulare kann. Echte DMs erst nach Vincents Go (Plan 08), im Labor gegen das nachgebaute Discord.

### 4. Zwischen Agenten
- `to: agent` wird eine Erwähnung mit Nachricht (`paperclipAgentMessage`), mit den Grenzen aus mention-wake (Abkühlzeit, Obergrenze) und den vorhandenen Rechten (`agent-interaction-policy.ts`). Fragen an Agenten sind schon heute Fragekarten mit `addresseeAgentId`.

### 5. Anleitung für die Agenten
- `skills/paperclip/SKILL.md` bekommt einen kurzen Abschnitt "Von dir aus schreiben": wann (fertig mit Ergebnis, blockiert, Frage, die nur ein Mensch beantworten kann, Meilenstein bei langen Aufgaben), wann nicht (jeder Zwischenschritt), wie (eine Nachricht, kurz, mit Link). Die veraltete Zeile 120 wird korrigiert.

## Messplan

Szenarien im Labor, geskriptete Agenten für Abläufe und Zählungen, echte Claude-Agenten für Qualität:
1. **Frage an den Menschen**: Mia braucht eine Entscheidung (zwei Optionen). Vorher: Fragekarte nur in der Aufgabe. Nachher: DM im nachgebauten Discord, Antwort per Option.
2. **Ergebnis fertig**: Paul liefert ein Ergebnis und schreibt eine Zeile mit Link.
3. **Problem**: Emil kommt nicht weiter (fehlender Zugang).
4. **Lange Aufgabe mit Meilensteinen**: Sara arbeitet 8 Schritte, Lageberichte werden gebündelt.
5. **Agent an Agent**: Lena bittet Paul um eine Zuarbeit und bekommt die Antwort in ihrer Aufgabe.
6. **Flut-Test**: ein Agent will 20 Lageberichte in 5 Minuten schicken.

Zahlen, vorher und nachher:
- Zeit von "Frage gestellt" bis "Mensch hat sie gesehen" (DM zugestellt) und bis "Agent arbeitet mit der Antwort weiter".
- Aufgaben, die ohne Eingriff ans Ziel kommen, wenn eine Frage im Weg steht (mit geskriptetem Menschen, der im nachgebauten Discord antwortet).
- Klicks und Kanalwechsel für den Menschen, um zu antworten (Ziel: 1 Klick in Discord, kein Öffnen von Paperclip).
- Verlorene Antworten (Antwort gegeben, Agent nicht geweckt) und doppelte Weckrufe. Ziel 0.
- Nachrichten pro Aufgabe und Mensch (Flut-Test: höchstens die erlaubte Zahl).
- Läufe, Tokens und Kosten pro Aufgabe. Eine Nachricht darf keinen zusätzlichen Lauf kosten, nur die Antwort weckt.
- Qualität mit echtem Claude-Agent (3 Durchläufe je Szenario 1 bis 3): Schreibt er, wenn er soll, und schweigt er sonst? Ist die Nachricht ohne Paperclip zu verstehen? Bewertung nach einer festen Liste (Anlass richtig, ein Satz Kern, Link dabei, Optionen eindeutig), dazu die Anzahl unnötiger Nachrichten.

## Risiken und offene Fragen an Vincent

- Zu viele Nachrichten sind schlimmer als keine. Deshalb Bündeln und eine harte Obergrenze von Anfang an, und Lageberichte standardmäßig aus.
- Echte DMs erst nach deinem Go (wie Plan 08). Alles andere läuft im Labor gegen das nachgebaute Discord.
- Frage 1: Neue Spalte für bevorzugten Kanal und Ruhezeiten in `user_notification_preferences` (zurückdrehbar per Migration). Einverstanden?
- Frage 3: Sollen Antworten aus Discord als Kommentar unter deinem Namen in der Aufgabe stehen (Vorschlag) oder unter "Discord"?

## Entscheidung (2026-12-11)

Vincent: "Ok für G1 & G2." Für die offenen Fragen gelten die Vorschläge: Antworten aus Discord stehen unter dem Namen des Menschen. Echte DMs weiterhin erst nach Vincents Go (Plan 08).

Nachtrag (2026-12-11): Mail über AgentMail und Chat in Paperclip hatte Vincent nie verlangt. Mail war mein eigener Vorschlag, den ich zu Unrecht als freigegeben behandelt habe; Chat in Paperclip stand nur im ersten Ideentext. Beides ist gestrichen. Stufe C (bevorzugter Kanal, Ruhezeiten) ist zurückgestellt. Reihenfolge laut Vincent ("joo passt so"): Stufe D (Agenten untereinander), dann M6 bis M8, dann das Konzept für G3.

Nachtrag (2026-12-12, selbst entschieden): Stufe C bleibt bis zum ersten Release zurückgestellt. Ein bevorzugter Kanal ergibt erst Sinn, wenn es mehr als einen Kanal gibt, und es gibt nur Discord. Ruhezeiten lohnen sich erst, wenn echte DMs laufen (nach Vincents Go) und jemand sagt, dass sie zur falschen Zeit kommen. Bis dahin reicht die Taktung aus Stufe A. Wieder aufnehmen, sobald echte DMs eine Woche laufen.
