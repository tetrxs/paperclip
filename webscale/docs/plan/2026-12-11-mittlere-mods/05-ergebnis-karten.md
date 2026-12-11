# M5 Ergebnis-Karten

## Was
Ein Ergebnis außerhalb von Paperclip steht als Karte mit aktuellem Zustand und einem Knopf für den nächsten Schritt: Pull Request (Mergen), geplanter Beitrag (Jetzt veröffentlichen, Verschieben), versendete Mail, veröffentlichte Seite. Der Mensch entscheidet mit einem Klick, statt in ein anderes Werkzeug zu wechseln.

## Was Paperclip schon hat
- `issue_work_products` (Typ, Anbieter, URL, Status, Metadaten), Routen zum Lesen, Anlegen, Ändern.
- Pull Requests: Zustand wird beim Lesen von GitHub geholt (`refreshPullRequestWorkProductMetadata`), aber nicht gespeichert und nicht regelmäßig neu geholt. Die Karte `RichWorkProductCard` zeigt Zustands-Chips.
- Es fehlt: jede Aktion (kein Mergen, kein Knopf), Typen für Beitrag, Mail, Seite, ein Planungszeitpunkt.

## Wie entwickeln
1. Allgemeines Aktionsmodell ohne neue Tabelle: Metadaten eines Arbeitsergebnisses dürfen `kind` (`pull_request`, `scheduled_post`, `email`, `page`, sonst frei), `scheduledAt` und `actions` (Liste erlaubter Aktionen) tragen. Validierung in `packages/shared`, Tests.
2. Route `POST /work-products/:id/actions/:action` (nur Menschen im Board, Aktivität wird protokolliert). Zwei Arten von Ausführung:
   - Direkt, wo Paperclip die Verbindung schon hat: Pull Request mergen über die vorhandenen GitHub-Zugangsdaten (`resolveGitHubOperationCredentials`).
   - Über den Agenten, wo nur er die Verbindung hat (Beitrag jetzt posten, verschieben): Paperclip weckt den zuständigen Agenten mit der Bitte als Kommentar. Das passt zu jeder Sparte, ohne für jede Plattform eigenen Code.
   Integrationstests für beide Wege, GitHub gegen eine nachgebaute API im Labor (Muster `fake-discord.mjs`, Basis-URL per Umgebungsvariable).
3. Live-Zustand: Pull-Request-Zustand in der UI alle 60 s neu holen, solange die Aufgabe offen ist, und Ergebnis in den Metadaten speichern, damit das Board ihn ohne GitHub-Aufruf kennt.
4. UI: Knopf auf `RichWorkProductCard` mit Bestätigung, Zustand nach der Aktion live. Komponententests.
5. Echtes Mergen auf echten Repositories erst nach Vincents Go; im Labor nur gegen die nachgebaute API.

## Wie prüfen
- Szenarien: `code` (Emil öffnet einen PR, Fake-GitHub), `social` mit geplantem Beitrag (Mia legt ein Ergebnis mit `scheduledAt` an und reagiert auf "Jetzt veröffentlichen").
- Zahlen: Klicks und Werkzeugwechsel vom Ergebnis bis zum erledigten nächsten Schritt (vorher: GitHub öffnen bzw. dem Agenten schreiben), Zeit bis der Zustand auf der Karte stimmt, Fehlerfall (GitHub lehnt ab: verständliche Meldung, nichts halb erledigt), Anfragen pro Minute durch das Neuholen, Kosten des Agentenlaufs für "Jetzt veröffentlichen".
- Prüfskript `webscale/lab/resultcardcheck.mjs`, Screenshots hell und dunkel, schmal.

## Nachtrag nach der Umsetzung (2026-12-11)
- Kein direktes Mergen durch den Server: Die GitHub-Zugangsdaten gibt Paperclip nur innerhalb eines aktiven Agentenlaufs heraus. Ein eigener Schreibweg für Menschen ist Vincents Entscheidung. Jetzt führt der Agent jede Aktion aus, auch das Mergen. Deshalb braucht es kein nachgebautes GitHub.
- PR-Zustand wird nicht beim Lesen gespeichert. Die UI holt ihn jede Minute neu, solange ein PR offen ist. Nach einer Aktion meldet der Agent den neuen Zustand selbst.
- Der Aktionslauf ist nicht an die Aufgabe gebunden (wie ein Erwähnungs-Weckruf), weil Paperclip Weckrufe zu erledigten Aufgaben abbricht.
- Szenarien heißen `pr`, `prrot`, `beitrag` (Gruppe `aktionen`).
- Messung: `webscale/docs/messungen/2026-12-11-m5-ergebnis-karten.md`.
