# 10 Abhängigkeiten und Backlog

## Was

Eine Aufgabe im Backlog mit `blockedByIssueIds` rückt nach `todo` und weckt den Bearbeiter, sobald der letzte Blocker `done` ist. Textverweise wie "nach WEB-26" schlägt Paperclip beim Anlegen als Verbindung vor oder verlangt sie. Eine fertige Teilaufgabe weckt den Leiter, wenn sonst nichts läuft.

## Beleg

WEB-65 und WEB-66 blieben im Backlog, obwohl WEB-26 seit zwei Tagen fertig war. Warten stand als Text ("startet nach WEB-26").

## Referenzen

- `server/src/services/issues.ts` `listWakeableBlockedDependents`: schließt `backlog` aus.
- `server/src/services/recovery/service.ts` `reconcileResolvedDependencyWakeBackstop`: nur `blocked`.
- `server/src/services/recovery/blocker-stall-wakeups.ts`: schließt Backlog-Wartende aus.
- `server/src/services/recovery/issue-graph-liveness.ts`: Markierung `blocked_by_assigned_backlog_issue`.
- Manuelle Beförderung heute: PATCH mit `expectedStatusVersion`, nur Statuswechsel (`routes/issues.ts` um 15226, `services/issues.ts` um 11944).
- Validierung beim Anlegen: `packages/shared/src/validators/issue.ts` `createIssueBaseSchema`.

## Wie entwickeln

1. Im Modul aus 05: Blocker wird `done`, Abhängige im Backlog mit Bearbeiter, deren Blocker alle fertig sind, gehen auf `todo` (Aktivitätseintrag, Akteur System) und werden geweckt.
2. Reine Funktion `findIssueReferences(text, identifierPrefix)` für Verweise wie "nach WEB-26", "after WEB-26", "blocked by #26". Beim Anlegen durch Agenten: Antwort enthält Vorschläge; mit Wort "nach/after" ohne Verbindung 422 mit Anleitung.
3. Teilaufgabe wird `done`, Eltern-Aufgabe hat keinen gültigen Handelnden (04): Weckruf an den Bearbeiter der Eltern-Aufgabe.

## Wie prüfen

- Unit-Tests für Verweise und Beförderung.
- Labor `durchlauf`, Fall "Backlog mit Verbindung": Totzeit nach Fertigstellung des Blockers vorher und nachher.
