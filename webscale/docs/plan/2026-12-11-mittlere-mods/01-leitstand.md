# M1 Leitstand

## Was
Eine Seite für den zweiten Monitor: eine Kachel pro Agent mit Name in Agentenfarbe, Ampel (arbeitet, wartet, frei, Fehler, pausiert), aktueller Aufgabe und Schritt, Kosten heute, offenen Freigaben und Wartegrund. Vollbild per Knopf, aktualisiert sich live, ohne Klick.

## Was Paperclip schon hat
- `DashboardLive` (`/dashboard/live`) mit `ActiveAgentsPanel`: zeigt laufende Läufe, nicht Agenten, und keine freien oder pausierten Agenten.
- `Agents`-Seite mit Status-Filtern, `AgentLifecycleStatus` (Status, Pausengrund).
- `GET /companies/:id/live-runs` (Agent, Aufgabe, Liveness, Kosten des Laufs), `GET /companies/:id/costs/by-agent?from&to`, `/approvals?status=pending` mit `requestedByAgentId`.
- Live-Schritt aus K2 (`live-step.ts`, `useBoardLiveSteps`), bisher pro Aufgabe.
- Kein Vollbild- oder Kiosk-Modus, keine Kachel pro Agent.

## Wie entwickeln
1. Reine Funktion `buildControlRoomTiles({ agents, liveRuns, costsToday, approvals, waitingReasons, liveSteps })` in `ui/src/lib/control-room.ts`. Ampel-Regeln: Fehler (Agent im Status error oder letzter Lauf gescheitert), pausiert, arbeitet (Lauf läuft), wartet (Lauf in der Warteschlange, geplanter neuer Versuch oder Freigabe offen), frei. Unit-Tests.
2. Seite `ui/src/pages/ControlRoom.tsx` unter `/:prefix/control-room`, Eintrag unter "More" in allen Seitenleisten. Nutzt nur vorhandene Routen, keine neue Server-Route geplant. Falls die Zahl der Anfragen zu hoch wird, eine Sammelroute `GET /companies/:id/control-room` nachziehen und den Plan anpassen.
3. Live-Schritt pro Agent: `useBoardLiveSteps` nach `agentId` statt `issueId` schlüsseln (Variante, keine Kopie).
4. Vollbild: Fullscreen-API, Seitenleiste ausgeblendet, Text groß genug für 2 m Abstand. Tokens, hell und dunkel.
5. Komponententests für Kachel und Seite.

## Wie prüfen
- Szenario: `board.mjs --hold 300` (drei Agenten arbeiten), dazu eine wartende Freigabe, ein pausierter Agent, ein Absturz.
- Zahlen vorher und nachher: Klicks und Seiten, bis man für alle fünf Agenten weiß, was sie tun, was sie heute gekostet haben und was auf eine Freigabe wartet (vorher über Agents, Dashboard Live, Costs, Approvals). Übereinstimmung jeder Kachel mit der API. Anfragen beim Laden und pro Minute. Zeit von Laufende bis Ampelwechsel.
- Prüfskript `webscale/lab/controlroomcheck.mjs`. Screenshots Vollbild hell und dunkel, schmal.

## Nachtrag nach der Umsetzung (2026-12-11)
- Keine neue Server-Route: sechs vorhandene Abfragen, 105 Anfragen beim Laden statt 429 für die vier alten Seiten.
- Live-Schritt über `useBoardLiveSteps` pro Aufgabe, keine Variante nach Agent nötig.
- Ampel „Fehler“ auch bei einer Aufgabe mit M3-Grund „letzter Lauf gescheitert“.
- Messung: `webscale/docs/messungen/2026-12-11-m1-leitstand.md`.
