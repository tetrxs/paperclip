# M7 Ein Eingang für alles

## Was
Vincent (2026-12-11): Inbox und Approvals werden ein Ort. Dort landet nur, was einen Menschen wirklich braucht: Freigaben, Fragen der Agenten, Probleme, Ergebnisse. Einheitlicher Stil. Name: "Inbox".

## Was Paperclip schon hat
- Der Eingang der Seitenleiste ist `/decisions` (`CoordinatorNeedsYou`), gespeist aus `GET /companies/:id/attention` (`server/src/services/attention.ts`). Er enthält schon Freigaben (`board_approval`, mit Approve, Reject, Revision direkt auf der Karte), Fragen und Bestätigungen der Agenten, Beitrittsanfragen, Probleme (fehlgeschlagene Läufe, Budget, Blocker, Wiederherstellung) und Prüfungen. Reiter: Needs you, Waiting, History. Gruppierung nach Art, Aufgabe, Agent, Projekt.
- Daneben eine eigene Zeile "Approvals" mit eigenem Zähler (`sidebar-badges.ts`, alle Freigaben der Firma in `pending` und `revision_requested`) und eigener Seite `/approvals` (Pending, All).
- Unterschiede: Der Eingang zählt nur Freigaben, die an mich gehen; `/approvals` zeigt alle der Firma, dazu `revision_requested` und die erledigten. Die beiden Zähler können sich widersprechen.
- `/inbox` ist ein älterer, aufgabenbezogener Eingang; die Seitenleiste nutzt ihn nicht.

## Wie entwickeln
1. Messen, was fehlt: Szenario mit Freigaben an Lena, an das Board, eine in `revision_requested`, eine erledigt. Zählen, welche im Eingang stehen und welche nur unter `/approvals`.
2. Was ein Mensch entscheiden muss und heute nur unter `/approvals` steht, kommt in den Eingang. Die Regel, wer etwas sieht, bleibt Paperclips eigene Zuordnung (`attention`-Zielgruppe); für Board-Mitglieder gilt, was dort schon für "alle" gilt. Server-Test zuerst.
3. Zeile "Approvals" in der Seitenleiste entfällt, ein einziger Zähler am Eingang. `/approvals` und `/approvals/pending` leiten auf den Eingang mit Filter Freigaben um; `/approvals/:id` (Detailseite) bleibt, Links aus Karten zeigen weiter dorthin.
4. Erledigte Freigaben stehen unter History im Eingang. Prüfen, ob `attention/history` sie schon führt, sonst ergänzen.
5. Ergebnisse (G2 Stufe A, `messageKind: result`) erscheinen als ruhige Meldung unter "updates", nicht als Entscheidung. Prüfen, was schon da ist.
6. Einheitlicher Stil: alle Karten über `NeedsYouCardKit`; Abweichungen sammeln und angleichen, Tokens nur.

## Wie prüfen
- Labor: `webscale/lab/inboxcheck.mjs` legt die Freigaben an und zählt: Dinge, die einen Menschen brauchen, an wie vielen Orten sie stehen, ob der Zähler am Eingang mit der Liste übereinstimmt, Klicks bis zur Entscheidung, Konsolenfehler.
- Ziel: jede offene Freigabe, Frage und jedes Problem an genau einem Ort; ein Zähler, der zur Liste passt; Freigabe mit 1 Klick vom Eingang aus.
- Screenshots hell und dunkel, Desktop und schmal.
