# K2 Live-Status auf Kanban-Karten

## Was
Arbeitet ein Agent an einer Aufgabe, zeigt ihre Karte einen pulsierenden Punkt in seiner Farbe und eine Zeile mit dem aktuellen Schritt. Der Text kommt aus dem letzten Werkzeugaufruf, allgemein formuliert: Befehl ("pnpm test"), Datei ("bearbeitet api.ts"), Werkzeug eines Connectors ("Notion: Seite anlegen"), sonst der letzte Zwischentext. Ohne aktiven Lauf: nichts.

## Referenzen
- Board-Karte in `ui/src/components/` (suchen: `KanbanBoard`, Karte)
- Live-Läufe: vorhandene Hooks für aktive Läufe und Transkripte (`useLiveRunTranscripts` o. ä.)
- `ui/src/components/task-chat/tool-taxonomy.ts` für die Beschreibung
- K3 für die Farbe

## Wie entwickeln
1. Test: Ableitung "letzter Schritt zu Text" für Befehl, Datei, Connector-Werkzeug, nur Text.
2. Ein Abruf für alle sichtbaren Karten (aktive Läufe der Firma), kein Abruf pro Karte.
3. Bewegung nur mit `prefers-reduced-motion: no-preference`.

## Wie prüfen
- Tests grün. Labor: Lauf mit Beispielprotokoll, Board zeigt Punkt und Zeile, nach Ende verschwindet beides.

## Abgleich mit dem Code (2026-12-11)
Der Live-Punkt existierte schon, kam auf der Tasks-Seite aber nie an (Paperclip-Fehler, eigener Commit). Das Server-Statusfeld `currentToolName` bleibt für Claude-Läufe leer, deshalb liest die Karte den Schritt aus dem Protokollende über die Adapter-Parser (`useLiveRunTranscripts`), eine Leseanfrage pro laufendem Lauf statt pro Karte. Messung: `webscale/docs/messungen/2026-12-11-k2-live-status.md`.
