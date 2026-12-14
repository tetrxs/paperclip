# Befund Verbund: zwei abgeschottete Server (14.12.2026)

## Was Vincent erlebt hat

Ein Kollege hat Vincents Paperclip über sein Tailscale erreichbar gemacht, die Projekte wurden gekoppelt, der Partner-Agent erschien bei Vincent im Team. Vincent öffnete den Chat mit ihm und schrieb. Die Oberfläche zeigte "Taking longer than usual…", eine Antwort kam nie. Ob die Verbindung trägt, war für beide nicht klar zu erkennen.

Wunsch: Zusammenarbeit im Team über zwei Paperclips, die beide abgeschottet sind (Firewall, keine öffentliche Adresse), mit einem Weg, der unabhängig von Ort, Firewall und Netz funktioniert, einfach einzurichten ist, und ausgiebig getestet.

## Ausgangsmessung im Labor

Labor A (Port 3199) und Labor B (Port 3399) auf einem Rechner, Kopplung direkt (`webscale/lab/verbund/g3run.mjs setup`), Stand `webscale/2026.1207` (066c6ac8b).

| Szenario | Ergebnis |
|---|---|
| Aufgabe: Lena (A) erwähnt "AB · Paul" mit Datei (`frage`) | bei B nach 2,5 s, Antwort bei A nach 5,1 s, fertig nach 6,8 s |
| Chat: ein Mensch auf A schreibt "AB · Paul" im Agenten-Chat (`chat`, neu) | kommt bei B nie an; kein Hinweis im Chat; kein Lauf des Stellvertreters; die Oberfläche wartet |
| Beide abgeschottet: A lädt mit einer Adresse ein, unter der niemand antwortet, B tritt ohne Adresse bei | Koppeln abgelehnt (`peer_unreachable`): "The side that creates the invite must be reachable" |

## Ursachen im Code

1. Chat: Der Chat mit einem Agenten ist eine Aufgabe mit `conversationAgentId` (`server/src/routes/issues.ts`, Route `/companies/:companyId/chats/:agentRef`). Beim Stellvertreter eines Partner-Agenten (Adaptertyp `federated`) läuft nie etwas. `onCommentCreated` in `server/src/modules/federation/application/use-cases.ts` leitet nur Erwähnungen und Antworten in bestehenden Gesprächen weiter, und nur von freigegebenen eigenen Agenten. Ein Mensch im Chat ist beides nicht: die Nachricht bleibt still liegen.
2. Die Oberfläche (`ui/src/hooks/useRunnerSubmission.ts`, `TaskChatThread.tsx`) wartet auf den Lauf des Agenten und zeigt nach 10 s "Taking longer than usual…". Beim Stellvertreter kommt dieser Lauf nie.
3. Netz: Der Verbund kennt "wir senden" (`push`) und "eine Seite holt ab" (`peer_pulls`, `self_pulls`). Mindestens eine Seite muss die andere erreichen. Sind beide abgeschottet, gibt es keinen Weg.
4. Zustand: Ob und wie eine Kopplung trägt, steht nur auf der Partnerkarte (`lastError`, `lastContactAt`); im Chat und in der Aufgabe sieht man nichts.

## Folgerung

Zuerst den Chat reparieren, weil er auch im Tailnet nie ging, unabhängig vom Netz. Danach ein Vermittler für den Fall, dass beide Seiten abgeschottet sind, dann einfache Einrichtung und ein Test über alle Netzlagen. Plan: `webscale/docs/plan/2026-12-14-verbund/`.
