# Messung M6: Ordnung in der Navigation (2026-12-11)

## Frage
Kommt man mit der neuen Seitenleiste schneller dorthin, wo man täglich hin will, ohne dass Wege verloren gehen und ohne zusätzliche Last beim Laden?

## Was gebaut ist
- Oben genau drei feste Punkte: Dashboard, Tasks, Inbox. Festgelegt in `ui/src/lib/coordinator-navigation.ts`, genutzt von `CoordinatorSidebar.tsx`.
- Der Knopf "New task" oben links ist weg. Eine neue Aufgabe geht weiter über das "+" an der Zeile Tasks, den Knopf "New Task" auf der Aufgabenseite und die Tastenkürzel.
- Chat steht jetzt unter More. Ungelesene Chats zeigt ein Zähler am More-Eintrag und neben Chat im Menü.
- Statt "Recents" steht unten "Projects": alle aktiven Projekte als Ordner. Aufgeklappt zeigen sie ihre letzten 12 Aufgaben mit dem Statussymbol in Board-Farbe, ein Klick öffnet die Aufgabe. Die Aufgaben werden erst beim Aufklappen geladen. Ohne Projekt steht dort ein Link "Create a project".
- Mobil zeigt die untere Leiste dieselben Punkte: Dashboard, Tasks, Inbox, dazu New task.
- Die Zeile "Approvals" bleibt bis M7 stehen. Angeheftete Ziele funktionieren unverändert.

## Aufbau
Labor wie immer. Skript `webscale/lab/navcheck.mjs --seed` legt die Projekte "Social Media" und "Buchhaltung" mit Aufgaben in verschiedenen Status an. Die Aufgaben sind keinem Agenten zugewiesen, deshalb wird niemand geweckt. Danach klickt das Skript die Wege wirklich durch und zählt die Klicks.

## Vorher und nachher (Desktop, 1440 px)

| | Vorher | Nachher |
|---|---|---|
| Einträge oben | New task, Chat, Tasks, Inbox, More | Dashboard, Tasks, Inbox, More |
| Klicks bis Dashboard | 2 (über More) | 1 |
| Klicks bis Tasks | 1 | 1 |
| Klicks bis Inbox | 1 | 1 |
| Klicks bis Chat | 1 | 2 (über More) |
| Klicks bis zu einer Aufgabe in einem Projekt | 4 (More, Projects, Projekt, Aufgabe) | 2 (Projekt aufklappen, Aufgabe) |
| API-Anfragen beim Laden der Aufgabenseite | 102 | 99 |
| Konsolenfehler | 1 (404 beim Vorwärmen einer kürzlich geöffneten Aufgabe) | 0 |

Chat kostet jetzt einen Klick mehr. Das folgt aus Vincents Vorgabe: oben genau drei Punkte.

## Tests
- `ui/src/lib/coordinator-navigation.test.ts`: drei feste Punkte in dieser Reihenfolge, Dashboard zeigt auf Responsibilities, wenn das die Startseite ist, More enthält Chat, Agenten und Leitstand, aber keinen der festen Punkte und keine doppelten Einträge, Cases nur, wenn eingeschaltet.
- `ui/src/components/MobileBottomNav.test.tsx`: mobile Leiste Dashboard, Tasks, Inbox, New task. Ohne die Änderung schlägt der Test fehl.
- Mitgelaufen: 23 UI-Testdateien rund um Seitenleiste, Layout und Recents, 596 Tests grün. UI-Typecheck ohne Fehler.

## Screenshots
`/home/lab/shots/m6after/`: Aufgabenseite hell und dunkel, Desktop und schmal, dazu Projekte aufgeklappt mit offenem More-Menü (hell und dunkel). Keine Konsolenfehler.
