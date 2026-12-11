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

## Anpassung beim Bauen (2026-12-11)
- Bestand: Zähler gab es im Server schon (`sidebar-badges`), Freigabekarten nur im Activity-Reiter, den die Chat-Ansicht nicht zeigt.
- Offene Freigaben je Aufgabe kommen mit der Ergebnis-Bilanz aus K4 (`pendingApprovalIds`), keine neue Route. Nur für Menschen, mit derselben Leseprüfung wie die Freigabeliste.
- Seitenleiste: eigene Zeile „Approvals“, nur solange etwas wartet, in allen drei Seitenleisten.
- Live: Freigabe-Ereignisse laden jetzt auch Karten und Aufgaben-Freigaben neu.
- Messung: `webscale/docs/messungen/2026-12-11-k8-freigaben-sichtbar.md`.
