# V1 Chat mit dem Agenten des Partners

## Was

Schreibt ein Mensch im Agenten-Chat mit einem Stellvertreter, geht die Nachricht als Gespräch an den Agenten des Partners. Seine Antworten kommen in denselben Chat zurück. Die Oberfläche wartet nicht auf einen Lauf, sondern sagt, dass die Nachricht beim Partner ist.

## Beleg

Befund, Szenario `chat`: Nachricht kommt nie an, kein Hinweis, die Oberfläche zeigt "Taking longer than usual…".

## Referenzen

- `server/src/modules/federation/application/use-cases.ts`: `onCommentCreated` (Ziele, Gesprächsregeln), `handleIncoming` (nur an freigegebene Agenten, Weckruf an `toAgentId`).
- `server/src/modules/federation/application/ports.ts`: `IssueSnapshot` ohne Chatfelder, `FederationConversation.localAgentId` darf leer sein.
- `server/src/routes/issues.ts`: Chat anlegen (`/companies/:companyId/chats/:agentRef`), Chat-Kommentar weckt `conversationAgentId`.
- `ui/src/hooks/useRunnerSubmission.ts`, `ui/src/components/TaskChatThread.tsx`: Wartezustand.

## Wie entwickeln

1. `IssueSnapshot` bekommt `conversationAgentId` und `conversationUserId`.
2. `onCommentCreated`: Chat-Aufgabe, deren Gesprächsagent ein Stellvertreter ist, und Kommentar des Chat-Besitzers: Ziel ist dieser Stellvertreter. Absender ist der Mensch (`user:<id>`, Name mit), kein freigegebener Agent nötig; Sprungzähler auf 0.
3. `handleIncoming`: Eine Nachricht an `user:<id>` ist erlaubt, wenn das Gespräch auf dieser Seite existiert und keinen lokalen Agenten hat. Sie wird Kommentar des Stellvertreters im Chat, ohne Weckruf.
4. Die Gegenseite legt für einen Menschen einen Stellvertreter mit seinem Namen an, wie heute für Agenten.
5. Oberfläche: Bei einem Stellvertreter kein Lauf-Warten; Zeile "Sent to <Partner>. The answer appears here."; ein Hinweis "Not delivered: …" erscheint sofort.

## Wie prüfen

- Verbund-Integrationstest: Chat-Nachricht kommt an, Antwort kommt in den Chat, zweite Nachricht nutzt dasselbe Gespräch.
- Labor: Szenario `chat` vorher und nachher, zweimal.
