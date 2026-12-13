# 02 blocked nur mit anderem Zuständigen

## Was

Ein Agent darf seine Aufgabe nur auf `blocked` setzen, wenn ein anderer zuständig ist: `blockedByIssueIds` zeigt auf eine offene Aufgabe, oder `unblockDescriptor.owner` ist ein anderer Agent, ein Mensch oder das Board. Sonst antwortet Paperclip mit 422 und einer Anleitung, was stattdessen zu tun ist. Geprüft wird serverseitig bei jedem Statuswechsel (Update und Update mit Kommentar).

## Beleg

Mindestens 13 Weckrufe `issue_unblock_requested` gingen an den Bearbeiter selbst: blockiert mit sich als Zuständigem, geweckt, "warte weiter", wieder blockiert.

## Referenzen

- `server/src/routes/issues.ts` `router.patch("/issues/:id")` (um Zeile 15223). Prüfung des Zuständigen um 15960 bis 16013: heute dürfen Agenten **nur sich selbst** nennen (`forbidden` sonst). Schranke `enteringBlocked` um 16015 bis 16076: 422 ohne offene Blocker, offene Interaktion oder Freigabe, oder Descriptor.
- `packages/shared/src/validators/issue.ts`: `createIssueBaseSchema` (`blockedByIssueIds`, `unblockDescriptor`; Owner `{agentId}`, `{userId}` oder `"board"`), `requireBlockedStatusForUnblockDescriptor`, `updateIssueSchema` (mit `comment`). `addIssueCommentSchema` kennt keinen Status: "Kommentar mit Status" ist PATCH mit `comment`.
- `server/src/services/issues.ts` `update`: `blockedTransitionAt`, `blockedOwnerNotifiedAt`, `syncBlockedByIssueIds`.
- `server/src/services/routable-blocked.ts` `deliverAgentUnblockNotification`: weckt nur Agenten-Owner, einzige Quelle von `issue_unblock_requested`.
- Fake-Agent im Labor: `webscale/lab/fake-claude.mjs` (`{"status": "blocked", "unblock": ...}` nennt sich selbst).

## Wie entwickeln

1. Reine Funktion `checkAgentBlockedTransition(facts)` neben `routable-blocked.ts`: Eingaben sind Akteur, Bearbeiter, offene Blocker, Descriptor-Owner, offene Interaktion oder Freigabe mit anderem Adressaten. Ergebnis `ok` oder `{ code, message }` mit Anleitung (Beispiele: Blocker-Aufgabe nennen, Fragekarte mit `addresseeAgentId`, Prüfstufe, Owner `board`). Unit-Tests zuerst.
2. Regel im Route-Handler umdrehen: Agenten dürfen andere Agenten der Firma, aktive Mitglieder und `board` nennen, nicht sich selbst. Firmengrenze bleibt.
3. Offene Interaktion oder Freigabe zählt nur, wenn ihr Adressat nicht der Bearbeiter ist (Anschluss an 03).
4. Menschen und Board setzen `blocked` wie bisher (sie sind selbst der Mensch, der zuständig sein kann).
5. Fehlermeldung und Beispiel landen in Schritt 11 auch im Skill.

## Wie prüfen

- Unit-Tests für jede Kombination.
- Route-Test: Agent blockiert mit sich selbst als Owner bekommt 422 mit Anleitung; mit anderem Agenten 200, und `routable-blocked` weckt den anderen.
- Labor `durchlauf`: Selbstblockaden vorher und nachher.
