# Messung K8 Freigaben sichtbar (2026-12-11)

Branch: `feat/approvals-visible`. Labor wie bei K5, zusätzlich `webscale/lab/measure.mjs freigabe --count 3 --label k8 --hold-approvals` (3 Aufgaben, LAB-104 bis LAB-106, zusammen 0,068715 $). Mia arbeitet, bittet um Freigabe und setzt die Aufgabe auf „in review“. Mit dem neuen Schalter `--hold-approvals` gibt niemand frei, die Freigaben bleiben offen.

Gemessen mit `webscale/lab/approvalcheck.mjs`:
- prüft jede Karte unter Tasks gegen die offenen Freigaben laut API (`/approvals?status=pending`, `/approvals/:id/issues`),
- liest die Seitenleiste,
- öffnet eine wartende Aufgabe und zählt die Klicks bis zur Freigabe,
- mit `--approve` gibt es die Freigabe per API frei und misst, wie lange das Banner noch steht.

Vorher: UI aus `15ae4ec1e` (Stand nach K5), gleiche Daten.

## Was es vorher schon gab

- Freigaben (`approvals`) mit Verknüpfung zu Aufgaben (`issue_approvals`), eine Freigabeseite `/approvals/:id` und eine Liste `/approvals/pending`.
- Der Server zählte offene Freigaben schon (`sidebar-badges`, Feld `approvals`), die Oberfläche nutzte die Zahl aber nirgends einzeln. Sie steckte nur in der Summe der Inbox.
- Freigabekarten mit Freigeben und Ablehnen im Reiter „Activity“ der Aufgabe. In der Chat-Ansicht, die das Labor wie unsere Instanz zeigt, gibt es diesen Reiter nicht. Von der Aufgabe aus führte kein Weg zur Freigabe.
- Live-Ereignisse zu Freigaben (`approval.created`, `approval.approved` …), die die Freigabelisten und den Seitenleistenzähler schon neu laden.

## Abweichungen vom Plan

- Keine eigene Route. Die offenen Freigaben je Aufgabe kommen in der Ergebnis-Bilanz aus K4 mit (`pendingApprovalIds`), dieselbe Anfrage pro Board. Der K4-Plan sah „2 Freigaben offen“ ohnehin auf der Karte vor.
- Nur Menschen (Board-Nutzer) bekommen die Liste, Agenten eine leere. Sichtbar ist nur, was die Leserechte für Freigaben erlauben (`approvalReadSqlCondition`, dieselbe Prüfung wie die Freigabeliste).
- „Wartet auf deine Freigabe“ heißt: wartet auf einen Menschen. Freigaben haben in Paperclip keinen festen Empfänger.
- Die Seitenleiste bekommt eine Zeile „Approvals“ mit Zähler, nur solange etwas wartet. In allen drei Seitenleisten (klassisch, Produktion, Koordinator).
- Die Marke auf der Karte ist ein eigener Link neben dem Kartenlink, kein verschachtelter. Ein Klick öffnet die älteste wartende Freigabe.
- Beschriftung Englisch wie die übrige Oberfläche („Waiting for your approval“, „2 approvals waiting“, „Open approval“).

## Szenarien

1. Board: Welche Karten zeigen eine wartende Freigabe, und stimmt der Link?
2. Seitenleiste: Ist die Zahl der wartenden Freigaben zu sehen?
3. Aufgabe: Sieht man beim Öffnen, dass sie auf eine Freigabe wartet? Wie viele Klicks bis zur Freigabe?
4. Nach dem Freigeben: Wie schnell verschwinden Banner und Marke ohne Neuladen?
5. Kosten: Anfragen und Konsolenfehler.

## Ergebnis

| Kennzahl | Vorher (LAB-104, LAB-105) | Nachher (LAB-104, LAB-105) |
|---|---|---|
| Karten mit wartender Freigabe laut API | 3 / 3 | 3 / 3 |
| davon auf der Karte markiert, Link stimmt | 0 / 0 | 3 / 3 |
| Abweichungen | 3 / 3 (fehlt) | 0 / 0 |
| Seitenleiste | nur „Inbox 3“ (gemischt) | zusätzlich „Approvals 3“, Link `/approvals/pending` |
| Banner beim Öffnen der Aufgabe | nein / nein | ja / ja |
| Klicks von der Aufgabe zur Freigabe | kein Weg (kein Activity-Reiter in der Chat-Ansicht) | 1 / 1 |
| Banner weg nach Freigabe (live, ohne Neuladen) | entfällt | 0,7 s |
| Zähler nach einer Freigabe | entfällt | 3 → 2, Marke an LAB-106 weg |
| API-Anfragen Board | 41 / 41 | 43 / 43 |
| Konsolenfehler | 1 (bekannter 404) | 1 (derselbe 404) |

Die zwei zusätzlichen Anfragen auf dem Board kommen von der Seitenleiste der Koordinator-Ansicht, die den Zähler aus `sidebar-badges` liest. Die anderen Seitenleisten hatten diese Anfrage schon. Nach der Freigabe hat Mia LAB-106 ohne weiteren Eingriff veröffentlicht und abgeschlossen.

Tokens und Kosten der Agenten: unverändert, die Mod zeigt nur an.

## Tests

- Server: `issue-outcomes.test.ts` (offene und zur Überarbeitung zurückgegebene Freigaben, älteste zuerst; entschiedene zählen nicht; ohne Lesebedingung keine Freigaben; die Bedingung wird angewandt), `issue-outcomes-routes.test.ts` (Board-Nutzer sehen sie, Agenten nicht).
- UI: `pending-approval.test.ts` (2), `IssueApprovalBanner.test.tsx` (2), Kartenmarke in `KanbanBoard.live.test.tsx` (3), Live-Aktualisierung in `LiveUpdatesProvider.test.ts` (2). Alle zuerst rot, dann grün.
- UI gesamt: 632 Dateien, 7580 grün, 1 übersprungen (K5: 7571). Typecheck aller Pakete grün. Server: Outcomes-, OpenAPI-, Sidebar-Badges- und Freigabe-Tests 160 von 160 grün.

## Screenshots

- `webscale/docs/screenshots/k8-nachher-hell-board.png`, `k8-nachher-dunkel-board.png`: Spalte In Review mit Marken, Seitenleiste mit „Approvals 3“.
- `webscale/docs/screenshots/k8-nachher-hell-task.png`, `k8-nachher-dunkel-task.png`: Banner über dem Chat.
- `webscale/docs/screenshots/k8-nachher-dark-narrow-board.png`: schmal und dunkel.
- `webscale/docs/screenshots/k8-vorher-board.png`, `k8-vorher-task.png`: dieselben Stellen vorher.

## Offene Schwächen

- Die Listenansicht der Aufgaben (IssuesList) zeigt weiter keine Marke, wie schon bei Kosten und Ergebnissen.
- Freigaben ohne Verknüpfung zu einer Aufgabe tauchen nur in der Seitenleiste auf, nicht auf Karten.
- In der schmalen Ansicht steht der Zähler im Menü hinter dem Burger; die untere Leiste zeigt weiter nur „Inbox“.
- Freigeben direkt aus dem Banner geht nicht, der Klick führt zur Freigabeseite. Das ist Absicht (Inhalt vor der Entscheidung sehen), kann aber ein Klick zu viel sein.
