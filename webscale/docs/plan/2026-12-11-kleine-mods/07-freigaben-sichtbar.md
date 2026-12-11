# K8 Freigaben sichtbar machen

## Was
Offene Freigaben fallen sofort auf: Zähler in der Seitenleiste, Banner "Wartet auf deine Freigabe" auf der Board-Karte und oben im Chat, ein Klick führt zur Freigabe.

## Referenzen
- `packages/db/src/schema/approvals.ts`, `issue_approvals.ts`, vorhandene Freigabe-Seiten und Inbox in `ui/src/pages/`
- Seitenleiste in `ui/src/components/`

## Wie entwickeln
1. Erst ansehen, wie Paperclip Freigaben heute zeigt. Nur ergänzen, was fehlt.
2. Test für Zähler und Banner-Logik.

## Wie prüfen
- Labor: Freigabe anlegen, Zähler, Banner und Link prüfen, nach Freigabe verschwindet beides.
