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
