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

## Nachtrag

Abweichungen und Entscheidungen bei der Umsetzung (14.12.):

1. Die Gesundheitsprüfung trägt keine Störung. Ein Fehler 422 oder 5xx der App wird im Werkzeug-Gateway zu `mcp_remote_status` und ändert den Gesundheitszustand der Verbindung nicht; die Gesundheit kennt nur den letzten Zustand, keinen Beginn, keine Zahl und keine Meldung. Deshalb die Tabelle `connection_incidents` (Migration `0520`): offen oder geschlossen, erste und letzte Beobachtung, Zahl der Fehler, letzter Fehler, Zeitpunkt der Meldung. Ein eindeutiger Index erlaubt je Verbindung nur eine offene Störung.
2. Eingehängt ist das Modul `server/src/modules/connection-outages/` am Ende jedes Werkzeugaufrufs: alle Stellen, die bisher `emitConnectionInvoked` riefen (20 im Gateway, 1 in der Aktionsprüfung), rufen jetzt `connectionCallSettled`. Als Ausfall zählt nur ein Fehler der App oder der Verbindung (Zeitüberschreitung, nicht erreichbar, Zugang oder Geheimnis fehlt, Fehlerstatus der entfernten App), nicht ein Fehler des Agenten (falsches Werkzeug, falsche Eingabe, verweigerte Freigabe) und nicht eine volle Laufzeit.
3. Die erste solche Fehlermeldung öffnet die Störung und meldet sie genau einmal über board-notify (Art `connection_outage`, Überschrift "App failing", an die zuständige Person der Firma). Weitere Fehler zählen nur mit. Der nächste erfolgreiche Aufruf schließt sie.
4. Im Labor zeigte sich: alle Agenten lassen die gestörte Verbindung aus, also kommt kein erfolgreicher Aufruf mehr, der die Störung schließt. Deshalb schließt auch eine bestandene Gesundheitsprüfung, die ein Mensch auslöst (Knopf unter Connectors, Bearbeiten, OAuth), die Störung. Die geplante Prüfung alle 15 Minuten schließt sie nicht: sie listet nur die Werkzeuge auf und bestand im Labor, während jeder Aufruf mit 422 scheiterte. Schlägt der nächste Aufruf nach der Reparatur wieder fehl, öffnet sich eine neue Störung mit einer neuen Meldung; der Mensch erfährt so, dass die Reparatur nicht gereicht hat.
5. Lauf-Kontext: der Weckruf trägt bis zu 5 offene Störungen der Firma (`outages`), der Prompt bekommt den Abschnitt "Outages" mit der Anweisung, die Verbindung nicht aufzurufen, nicht zu blockieren und im Ergebnis zu sagen, was deshalb fehlt. Eingebaut in `buildPaperclipWakePayload` und `renderPaperclipWakePromptBody`, nicht in `task-context.ts`: dort entsteht der Weckruf, den alle Adapter lesen.
6. Blockieren an einer Störung verhindert schon Schritt 02 (blocked nur mit anderem Zuständigen); Routinen laufen damit weiter. Einen eigenen Weg für Routinen habe ich nicht gebaut.
7. Startprüfung der Umgebung: die bekannte Falle `NODE_ENV=production` im Agentenprozess deckt Schritt 11 schon im Quellcode ab. Eine allgemeine Liste von Fallen ohne zweiten Beleg habe ich nicht gebaut (Bauchentscheidung, kein Befund dafür).
8. Fehlgeschlagene Gesundheitsprüfungen öffnen noch keine Störung; nur echte Aufrufe tun das. So meldet Paperclip nur, was Agenten wirklich trifft.
9. Zwei Fehler aus den Labormessungen der Schritte 04 bis 08 sind mitbehoben, weil der Fall `pause` sonst Paul dauerhaft in `pausing` ließ und jede Gesamtmessung einen Handgriff brauchte:
   - Ein alter Gesprächslauf (claude_local), der schon beim Start abgebrochen wurde, hatte keinen anerkannten Haltebeweis. Jetzt gilt eine abgeschlossene Startquittung ohne begonnene Arbeit als Beweis (`agent-execution-stop.ts`). Die erste Gesamtmessung zeigte einen zweiten Weg in denselben Hänger: ein Weckruf, der Paul während des Pausierens erreicht, wird beim Ausführungsstart mit `agent_not_invokable` abgewiesen, bevor ein Adapter läuft, und auch dieser Lauf hatte keinen Beweis. Jetzt gilt er ebenfalls als gestoppt, solange weder Prozess noch Sitzung noch ein Ausführungsereignis zu sehen sind. Danach beendete Paul das Pausieren im Labor ohne Handgriff.
   - Ein Weckruf an den Vorgesetzten, der hinter einem laufenden Lauf zurückgehalten wird (`deferred_issue_execution`), zählte als "nicht erreichbar". Jetzt zählt er als übergeben (`recovery/service.ts`).
10. Labor: `webscale/lab/fake-mcp.mjs` ist eine echte entfernte MCP-App (Port 3197) mit einstellbarem Status. Der Fake-Agent kann über das Gateway des Laufs Werkzeuge aufrufen (`mcpCall`) und lässt eine Verbindung aus, die im Abschnitt "Outages" steht. Der Fall `verbindung` lässt zwei Aufgaben nacheinander dieselbe App brauchen, wie zwei Routinenläufe.
