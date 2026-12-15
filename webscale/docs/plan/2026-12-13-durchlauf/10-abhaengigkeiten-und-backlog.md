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

## Nachtrag

Abweichungen und Entscheidungen bei der Umsetzung (14.12.):

1. Die Beförderung liegt nicht im Modul `flow-check`, sondern im Dienst `server/src/services/backlog-dependent-release.ts`. Sie braucht `issueService.update` mit `expectedStatusVersion` und die Bereitschaftsprüfung `listIssueDependencyReadinessMap` aus `services/issues.ts`; beides gehört nicht in die reine Domäne des Moduls. `releaseReadyBacklogDependents` nimmt Abhängige im Status `backlog` mit Bearbeiter (Agent) und ohne Gesprächsagenten, deren Blocker alle fertig sind, setzt sie auf `todo` und schreibt einen Aktivitätseintrag mit Akteur System (`dependency-release`, Grund `blockers_done`, die Blocker). Ein Versionskonflikt (409, 422) überspringt die Aufgabe und schreibt ins Log.
2. Drei Aufrufstellen, jeweils direkt vor `listWakeableBlockedDependents`, damit die beförderte Aufgabe im selben Durchgang geweckt wird: PATCH der Aufgabe, Kommentar mit Statuswechsel und der Statusbeschluss der nativen Laufzeit (`status-decision-committer.ts`, in dessen Transaktion). In den beiden Routen ist ein Fehler der Beförderung nicht tödlich; er landet im Log, der Statuswechsel des Blockers bleibt.
3. Eine Aufgabe im Backlog ohne Blocker bleibt im Backlog. Das ist bewusstes Parken und kein fehlender Handelnder. Ebenso bleibt eine Aufgabe ohne Bearbeiter im Backlog; sie hätte nach `todo` niemanden zum Wecken.
4. Verweise im Text: Die reine Funktion heißt `findWaitReferences(text, prefix)` (Modul `flow-check`, Domäne). Sie erkennt nur Verweise hinter einem Wartewort (nach, after, blocked by, waits for, wartet auf, sobald, once, depends on, abhängig von, hängt ab von, erst wenn), auch Listen ("nach WEB-26 und WEB-27") und `#26`. Ein bloßes "siehe WEB-26" ist kein Warten.
5. Statt Vorschlägen in der Antwort gibt es nur die 422. Ein Agent liest Vorschläge in einer erfolgreichen Antwort selten; die 422 mit `code: "issue_wait_reference_unlinked"` nennt die Kennungen, und der Agent legt die Aufgabe im nächsten Versuch richtig an. Sie gilt nur für Agenten, nur beim Anlegen (Firma und Teilaufgabe), nur bei offenem Zielstatus und nur für Verweise auf offene Aufgaben derselben Firma, die noch nicht verbunden sind. Menschen schreiben weiter frei.
6. Eine Vorprüfung ohne Präfix (`hasWaitReference`) erspart die Datenbankabfrage, wenn der Text kein Wartewort mit Kennung enthält.
7. Die Skill-Anleitung (`skills/paperclip/SKILL.md`) sagt den Agenten, wie man eine Aufgabe anlegt, die nach einer anderen startet, und was die 422 bedeutet.
8. Punkt 3 (Weckruf an den Leiter) ist nicht eigens gebaut. Eine Eltern-Aufgabe wird heute geweckt, wenn alle Teilaufgaben fertig oder abgebrochen sind (`getWakeableParentAfterChildCompletion`). Fehlt einer offenen Teilaufgabe der Handelnde, repariert das Schritt 04 an der Teilaufgabe selbst (Grund `no_owner` oder `run_ended_without_next_step`); der Weckruf an den Leiter dazwischen würde nur einen zweiten Weg für dieselbe Lücke öffnen. Ein Backlog-Geschwister mit Blocker rückt jetzt selbst nach (Punkt 1). Bauchentscheidung: nicht bauen, im Labor beobachten.
9. Labor: neuer Fall `textwarten`. Emil legt zu "Release vorbereiten" zwei Teilaufgaben an, die zweite mit "Startet nach <erste>." im Text, aber ohne Verbindung. Vorher entsteht sie unverbunden und bleibt liegen; nachher lehnt Paperclip sie mit 422 ab, der Fake-Agent legt sie mit `blockedByIssueIds` an, und sie startet, sobald die erste fertig ist.

## Nachtrag 2 (15.12.): Punkt 3 im Labor

Beobachtet mit dem neuen Fall `leiterwartet`: Emil legt zwei Teilaufgaben an (Mia schnell, Sara langsam), schreibt "Ich warte auf die Teilaufgaben." und hält sonst nichts fest. Der Weckruf am Ende kam schon vorher (`issue_children_completed`), der Leiter schloss ohne Eingriff ab. Das Problem lag dazwischen: Schritt 04 sah keinen nächsten Handelnden, weckte Emil zweimal zur Reparatur, dann Lena, schrieb dann die Systemnotiz "Paperclip exhausted the bounded original-owner disposition repair" und schickte dem Menschen "Action needed", während die Teilaufgaben liefen.

Bauchentscheidung: kein eigener Weckruf an den Leiter (der kommt schon), sondern offene Teilaufgaben zählen als Warten. `resolveNextActor` kennt dafür `hasOpenChildren` (Weg `children`), die Reparatur den Grund `children`. Teilaufgaben im Backlog zählen nicht, sie sind geparkt (wie in Punkt 3 dieses Nachtrags). Steckt eine Teilaufgabe selbst fest, repariert Schritt 04 sie dort. Messung: `webscale/docs/messungen/2026-12-15-leiter-wartet.md`.
