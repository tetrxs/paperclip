# M2 Übergabe-Zeitleiste

## Was
Ein Balken pro Aufgabe, oben im Aufgaben-Chat aufklappbar: Abschnitte in Agentenfarbe, wer die Aufgabe wann hatte, graue Abschnitte, wo sie gewartet hat (mit Wartegrund aus M3), Punkte für Läufe. Beantwortet "Wo hing es?" ohne den Verlauf zu lesen.

## Was Paperclip schon hat
- `activity_log` mit `issue.updated` (Zuständiger, Status, `_previous`), `issue.checked_out`, `issue.released`, `issue.blockers_updated`, Freigaben, Fragen.
- `GET /issues/:id/activity` und `GET /issues/:id/runs` (`heartbeat_runs.issue_id`).
- `extractIssueTimelineEvents()` (`ui/src/lib/issue-timeline-events.ts`): macht schon Punkt-Ereignisse für Status- und Zuständigen-Wechsel, die im Chat als Marker stehen.
- Es fehlen Zeitabschnitte (von, bis), ein Balken und die Wartezeiten.

## Wie entwickeln
1. Reine Funktion `buildHandoffTimeline(activity, runs, now)` in `ui/src/lib/handoff-timeline.ts`, aufbauend auf `extractIssueTimelineEvents` (dort `checked_out`, `released`, Freigaben ergänzen). Ergebnis: Abschnitte `{ holder, kind: "working" | "waiting" | "idle", from, to, reason }`. Unit-Tests mit echten Aktivitätsfolgen aus dem Labor als Fixtures.
2. Komponente `HandoffTimeline` (SVG oder Flex-Balken, Tokens, Agentenfarben aus K3), Tooltip mit Dauer, Klick springt zur Stelle im Chat. Komponententests.
3. Einbau oben im Chat neben dem Status, eingeklappt eine Zeile, aufgeklappt mit Legende. Keine neue Server-Route; nur wenn die Aktivität zu groß wird, eine serverseitige Zusammenfassung nachziehen.

## Wie prüfen
- Szenarien `pruefung` (Mia an Paul), `leitung` (Lena mit drei Teilaufgaben), `freigabe` (Wartezeit auf Menschen), `blockiert`.
- Zahlen: Übereinstimmung der Abschnitte mit der Ground Truth (Zuständige und Zeiten laut Aktivität, Toleranz 1 s), Anteil der Wartezeit, der einen Grund hat, Klicks bis zur Antwort "wer hatte sie am längsten, wo hat sie gewartet" (vorher: Verlauf lesen), Anfragen, Renderzeit bei 200 Ereignissen.
- Prüfskript `webscale/lab/timelinecheck.mjs`, Screenshots hell und dunkel, schmal.

## Nachtrag nach der Umsetzung (2026-12-11)
- Die Zeitleiste lädt den ganzen Verlauf selbst (Schlüssel wie „ganzer Verlauf“ der Seite), weil die Seite sonst nur das jüngste Fenster hat. Zwei Anfragen mehr.
- Kein Sprung vom Abschnitt in den Chat, stattdessen Tooltip und aufklappbare Liste mit Uhrzeiten.
- Läufe für eine andere Aufgabe (`contextIssueId`) zählen nicht als Arbeit, gefunden bei der Messung.
- Messung: `webscale/docs/messungen/2026-12-11-m2-uebergabe-zeitleiste.md`.
