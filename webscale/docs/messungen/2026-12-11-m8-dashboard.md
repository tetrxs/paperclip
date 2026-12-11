# Messung M8: Dashboard für jede Art von Arbeit (2026-12-11)

## Frage
Beantwortet das Dashboard ohne weiteren Klick die vier täglichen Fragen "Was braucht mich?", "Was läuft?", "Was ist fertig?", "Was hängt?", für Buchhaltung und Social Media genauso wie für Software, und lädt es dabei nicht mehr als das alte?

## Was gebaut ist
- Neues festes Dashboard im Coordinator (`ui/src/pages/WorkDashboard.tsx`), sechs Abschnitte als Karten:
  - Needs you: Zahl wie am Eingang, dazu die ersten drei Einträge, Link in den Eingang.
  - Running now: Aufgaben in Arbeit mit Agent.
  - Finished this week: in den letzten 7 Tagen erledigte Aufgaben, dazu die Zahl der Ergebnis-Meldungen der Agenten (M7).
  - Stuck: blockierte Aufgaben mit Grund ("Waiting on LAB-9"), wenn der Blocker bekannt ist.
  - Projects: je Projekt eine Leiste in den Board-Farben der Status und "x of y done".
  - Costs this month: Ausgaben im Monat und Budget.
- Vorlagen oben rechts: Overview (Standard), Content and social media, Administration and accounting, Software. Eine Vorlage ändert nur Reihenfolge und Wörter (z. B. "posts" statt "tasks"), Daten sind dieselben. Gespeichert pro Firma im Browser (`paperclip.dashboardPreset.<firma>`), keine Schemaänderung. Reine Funktionen in `ui/src/lib/dashboard-layout.ts`.
- Agenten-Dashboards (Responsibilities) sind geparkt: Die Startseite ist immer das Dashboard (`ui/src/lib/company-home.ts`), der Eintrag "Dashboard" zeigt immer das feste Dashboard. Ist der vorhandene Schalter `enableResponsibilities` an, steht "Agent dashboards" unter More. Nichts gelöscht, Daten unangetastet.
- Die klassische Oberfläche behält ihr altes Dashboard (`ui/src/pages/DashboardRoute.tsx`).
- Nur vorhandene APIs, kein Serverwechsel.

## Aufbau
Labor wie immer, mit den Aufgaben aus M6 (Projekte Social Media und Buchhaltung), den Freigaben aus M7 und den G2-Meldungen. `webscale/lab/dashcheck.mjs` holt die Wahrheit aus der API (Eingangs-Zähler, Aufgaben in Arbeit, in 7 Tagen erledigt, blockiert) und vergleicht sie mit den Zahlen auf der Seite. `webscale/lab/dashpark.mjs` schaltet Responsibilities für den Lauf an und prüft Startseite, More und Erreichbarkeit.

## Vorher und nachher (1440 px)

| | Vorher (altes Dashboard) | Nachher |
|---|---|---|
| Was braucht mich? | nein, nur "1 Pending Approvals" statt 37 Einträge im Eingang | ja, 37 |
| Was läuft? | ja, "7 Tasks In Progress" | ja, 7 mit Agent und Aufgabe |
| Was ist fertig? | nein | ja, 216 in 7 Tagen plus Ergebnis-Meldungen |
| Was hängt? | nur als Zahl im Kleingedruckten ("29 blocked") | ja, 29 mit Grund |
| API-Anfragen beim Laden | 160 | 97 |
| Zeit bis Ruhe im Netz | 9,9 s | 6,3 bis 7,1 s |
| Konsolenfehler | 0 | 0 |

Alle vier Vorlagen und die schmale Ansicht (390 px) beantworten 4 von 4 Fragen mit den richtigen Zahlen. Die Reihenfolge folgt der Vorlage, zum Beispiel Administration: Needs you, Stuck, Finished, Running, Projects, Costs.

## Agenten-Dashboards geparkt
Mit eingeschaltetem `enableResponsibilities`: Die Firmenadresse `/LAB` landet auf `/LAB/dashboard`, More zeigt "Agent dashboards", der Klick öffnet `/LAB/responsibilities` mit der angelegten Verantwortung. Zeilen in `responsibilities` vor und nach dem Lauf gleich (2, unverändertes `updated_at`). Keine Konsolenfehler. Danach ist der Schalter wieder aus.

## Tests
- `ui/src/lib/dashboard-layout.test.ts` (neu): alle sechs Abschnitte in jeder Vorlage, "Needs you" zuerst, Rückfall auf Overview, Wörter je Vorlage, Speicher-Schlüssel, "fertig in 7 Tagen", Projektfortschritt ohne abgebrochene Aufgaben.
- `ui/src/pages/WorkDashboard.test.tsx` (neu): die vier Zahlen, Reihenfolge und Wörter je Vorlage, Projektleiste in Statusfarben.
- `ui/src/lib/company-home.test.ts` und `coordinator-navigation.test.ts` angepasst: Startseite bleibt Dashboard, "Agent dashboards" nur mit Schalter unter More. Beide waren vor der Änderung rot.
- Mitgelaufen: 26 UI-Testdateien rund um Navigation, Startseite und Dashboard, 210 Tests grün. UI-Typecheck ohne Fehler.

## Screenshots
`/home/lab/shots/m8-<vorlage>-<hell|dunkel>-<desktop|narrow>.png` für alle vier Vorlagen.

## Offen
- "Finished this week" zählt erledigte Aufgaben. Eigene Ergebnisarten (Beiträge, Rechnungen, Pull Requests) aus der Ergebnis-Bilanz K4 könnten später die Wörter je Vorlage ersetzen.
- Die Vorlage gilt pro Browser, nicht pro Person auf allen Geräten.
