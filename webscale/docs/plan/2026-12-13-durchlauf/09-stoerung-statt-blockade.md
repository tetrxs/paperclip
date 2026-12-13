# 09 Störung statt Blockade

## Was

Fällt eine Verbindung oder ein Werkzeug aus, erfasst Paperclip das einmal als Störung, meldet es einmal und nennt es im Lauf-Kontext ("Slack ist aus, mach ohne weiter"). Aufgaben und Routinen blockieren nicht daran. Bekannte Umgebungsfallen (z. B. `NODE_ENV=production` im Agentenprozess) prüft Paperclip beim Start.

## Beleg

Slack antwortete mit 422; Routinen-Aufgaben blockierten dauerhaft.

## Referenzen

- `server/src/services/tool-gateway.ts` (`ToolGatewayHttpError`, 422).
- `server/src/services/tool-access/catalog/failures.ts`, `mcp-connection-failure.ts`, `tool-connection-health-*.ts`: vorhandene Klassifizierung von Fehlern.
- `server/src/services/routines.ts` `dispatchRoutineRun`.
- KI-Verbindungen haben einen eigenen Weg: `connection-intent-delivery.ts` `restoreAiBlockedTask`.
- Vorbefund: kein Code macht aus einem Verbindungsfehler direkt `blocked`; das tut der Agent selbst. Der Fix liegt deshalb in Kontext und Regeln (02, 11) und in einer sichtbaren Störung.

## Wie entwickeln

1. Störungen als Zustand pro Verbindung aus der vorhandenen Gesundheitsprüfung lesen; fehlt ein Speicherort, Tabelle `connection_incidents` (offen, geschlossen, erste und letzte Beobachtung).
2. Lauf-Kontext: Abschnitt "Ausfälle" im Prompt (`server/src/services/heartbeat/task-context.ts`) mit der Anweisung, ohne die Verbindung weiterzumachen.
3. Eine Meldung pro Störung (board-notify), nicht pro Aufgabe.
4. `blocked` mit Grund "Verbindung aus" ist nach 02 nur mit anderem Zuständigen möglich; Routinen laufen weiter.
5. Startprüfung der Umgebung als Liste bekannter Fallen, Ergebnis im Protokoll und im Lauf-Kontext.

## Wie prüfen

- Unit-Tests für die Zusammenfassung von Störungen.
- Labor `durchlauf`, Fall "Verbindung liefert 422": Aufgabe wird fertig, eine Meldung, Totzeit 0.
