# M6 Ordnung in der Navigation

## Was
Vincent (2026-12-11): Oben genau drei feste Punkte: Dashboard, Tasks, Eingang. Der Knopf "New task" oben links fällt weg. Agenten, Leitstand und Weiteres bleiben unter "More". Statt "Recents" steht unten "Projects": Ordner sind Projekte, darunter ihre Aufgaben in der Farbe ihres Status wie im Board, ein Klick öffnet die Aufgabe.

## Was Paperclip schon hat
- Die Seitenleiste der Koordinator-Oberfläche ist `ui/src/components/CoordinatorSidebar.tsx`: oben "New task", dann Chat, Tasks (mit "+" beim Überfahren), Inbox (`/decisions`), eine eigene Zeile "Approvals", angeheftete Ziele, "More" als Ausklappmenü, unten "Recents" aus Aufgaben, Chats und besuchten Projekten.
- Dashboard liegt heute unter More (zwei Klicks), außer wenn "Responsibilities" als Startseite eingeschaltet ist.
- `SidebarProjectTasks.tsx` kann schon genau das Gewünschte: Projekt als Ordner, aufgeklappt die letzten 12 Aufgaben mit `StatusIcon` in der Statusfarbe, Klick öffnet die Aufgabe. Die Aufgaben werden erst beim Aufklappen geladen.
- Anheften (`usePinnedNavigation`) bleibt unverändert.
- Mobil: `MobileBottomNav.tsx` zeigt Chat, Tasks, Inbox, New task.

## Wie entwickeln
1. Reine Funktion für die festen Punkte (`coordinatorPrimaryDestinations`): Dashboard (`/dashboard`, bei eingeschalteter Startseite `/responsibilities`), Tasks, Inbox. Chat wandert nach More, mit Zähler für ungelesene Chats am More-Eintrag. Test zuerst.
2. Knopf "New task" oben entfernen. Das "+" an der Zeile Tasks bleibt, ebenso "New task" auf der Aufgabenseite und die Tastenkürzel. So geht kein Weg verloren.
3. "Recents" durch "Projects" ersetzen: alle nicht archivierten Projekte in ihrer Reihenfolge, jeder Eintrag ist `SidebarProjectTasks`. Leerer Zustand: Link "Projekt anlegen" zur Projektseite. Aufklappzustand pro Projekt bleibt in der Sitzung erhalten.
4. Die Zeile "Approvals" bleibt bis M7, dort geht sie in den Eingang auf.
5. Mobil gleichziehen: Dashboard, Tasks, Inbox, New task.

## Wie prüfen
- Komponententests für die Seitenleiste: drei feste Punkte in dieser Reihenfolge, kein "New task" oben, Chat in More, Projekte statt Recents, Aufgaben erst beim Aufklappen geladen.
- Labor: Skript `webscale/lab/navcheck.mjs` misst vorher und nachher Klicks bis Dashboard, Tasks, Inbox, bis zu einer Aufgabe in einem Projekt und bis Chat, die Zahl der Einträge oben, API-Anfragen beim Laden, Konsolenfehler.
- Screenshots hell und dunkel, Desktop und schmal (390 px, dort als Menü).
- Ziel: Dashboard 1 Klick statt 2, Aufgabe im Projekt 2 Klicks statt 4, keine zusätzlichen Anfragen beim Laden.
