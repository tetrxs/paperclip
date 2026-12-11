# Messung M5 Ergebnis-Karten (2026-12-11)

Branch: `feat/result-cards`. Labor wie bei M1 bis M4, dazu:
- Neue Szenarien in `measure.mjs`, als Gruppe `aktionen`:
  - `pr`: Emil öffnet PR #12. Auf "Mergen" mergt er und meldet `state: merged`.
  - `prrot`: Emil öffnet PR #13. Beim Mergen lehnt GitHub ab, weil der Pflicht-Check "test" rot ist. Emil meldet das als Fehlschlag.
  - `beitrag`: Mia legt einen geplanten Beitrag an (`kind: scheduled_post`, `scheduledAt` 30.12. 09:00, Aktionen "Publish now" und "Reschedule" mit Notiz).
- `fake-claude.mjs` kennt jetzt `onAction` (Schritte, wenn Paperclip den Agenten mit einer Ergebnis-Aktion weckt) und `reportAction` (schreibt `pendingAction: null` und `lastAction` zurück, wie es der Auftrag an den Agenten verlangt).
- Prüfskript `webscale/lab/resultcardcheck.mjs --task LAB-200 --act merge`: Es öffnet die Aufgabe und liest die Knöpfe unter der Ergebnis-Karte. Dann klickt es die Aktion und "Confirm" und misst die Zeit, bis die Karte das Ergebnis zeigt. Mit `--idle 65` zählt es die Anfragen, während die Seite ruht. Es erfasst Konsolenfehler und mit `--shot` Screenshots.

Aufgaben: LAB-195 bis LAB-206 (12 Aufgaben aus `aktionen`; davon sind LAB-192 bis LAB-194 Reste aus der Entwicklung). Alle 9 Durchläufe der letzten beiden Messungen waren erledigt (2/2 und 7/7), mit einem Lauf pro Aufgabe, keinem Fehllauf und keinem doppelten Lauf.

## Was es vorher schon gab

`issue_work_products` mit Typ, Anbieter, URL, Status und Metadaten. Pull Requests holen ihren Zustand beim Lesen von GitHub (`refreshPullRequestWorkProductMetadata`), aber nur, wenn die Seite neu lädt. Im Chat steht ein Ergebnis als Zeile (`ArtifactRow`) oder als Karte (`RichWorkProductCard`). Einen Knopf für den nächsten Schritt gibt es nicht. Wer mergen oder veröffentlichen will, wechselt zu GitHub oder zum Planer oder schreibt dem Agenten. Ein Kommentar auf eine erledigte Aufgabe öffnet sie dabei wieder (im Labor gesehen: `issue_reopened_via_comment` auf LAB-196), und auf der Karte steht danach nicht, ob es geklappt hat.

## Was neu ist

- **Aktionsmodell ohne neue Tabelle** (`packages/shared/src/work-product-actions.ts`): Ein offener PR, der kein Entwurf ist, bietet "Merge" an. Jedes Ergebnis kann in `metadata.actions` eigene Aktionen anbieten (`key`, `label`, optional `input: "note"`). Dazu kommen `metadata.scheduledAt`, `metadata.pendingAction` (läuft nach 15 Minuten ab) und `metadata.lastAction` (`done` oder `failed` mit Meldung). Das ist für jede Sparte gleich: Beitrag, Mail, Seite, Rechnung.
- **Route** `POST /api/work-products/:id/actions/:action` mit optionaler Notiz (bis 500 Zeichen). Nur Menschen im Board dürfen sie aufrufen. Sie prüft, ob die Aktion angeboten wird und nicht schon läuft. Dann merkt sie die Bitte als `pendingAction` vor und weckt den Agenten, der das Ergebnis angelegt hat (sonst den Zuständigen der Aufgabe). Klappt das Wecken nicht, nimmt sie die Vormerkung zurück und meldet "Paperclip could not wake Emil. Nothing was requested; try again later." Ist der Agent pausiert, kommt sofort eine klare Meldung. Jede Bitte steht im Aktivitätsprotokoll (`issue.work_product_action_requested`).
- **Auftrag an den Agenten**: Ein klarer Text mit erster Zeile `[work-product-action] ...`. Er sagt, was gewünscht ist, wie der Agent das Ergebnis zurückmeldet (PATCH mit `lastAction`) und dass er erledigte Aktionen und den Zeitpunkt aktuell hält. Danach schreibt der Agent einen Kommentar.
- **Karte** (`WorkProductActionBar` unter Zeile oder Karte im Chat): Sie zeigt "Scheduled for …", einen Knopf je Aktion und eine Bestätigungszeile mit Titel ("Publish now “Beitrag: Danke für 2026”?"), bei Bedarf mit Notizfeld. Während der Agent arbeitet, steht dort "Merge requested, Emil is on it". Danach steht das Ergebnis da, ein Fehlschlag in Rot mit der Meldung des Agenten. Bei einem offenen PR holt die Seite den Zustand jede Minute neu.

## Abweichungen vom Plan

- **Kein direktes Mergen durch den Server.** Der Plan nahm an, Paperclip habe den Weg schon (`resolveGitHubOperationCredentials`). Diese Zugangsdaten gibt Paperclip aber nur innerhalb eines aktiven Agentenlaufs heraus, gebunden an dessen Identität. Ein Merge durch den Server im Namen eines Menschen wäre ein neuer Schreibweg zu GitHub mit eigener Rechtefrage. Das ist Vincents Entscheidung (steht in der Übergabe). Jetzt mergt der Agent, der den PR geöffnet hat, mit seinen eigenen Rechten. Das ist derselbe Weg wie bei einem Beitrag, und das nachgebaute GitHub ist dafür nicht nötig.
- **Kein Speichern des PR-Zustands beim Lesen.** Die UI holt ihn jede Minute neu, solange ein PR offen ist. Den gemeldeten Zustand nach einer Aktion speichert der Agent selbst.
- **Der Aktionslauf ist nicht an die Aufgabe gebunden.** Paperclip bricht Weckrufe zu erledigten Aufgaben ab ("issue reached terminal status", danach "continuation_task_ownership_changed"). Der Aktionslauf geht deshalb wie ein Erwähnungs-Weckruf nur an den Agenten, mit dem Auftrag als Nachricht. Folge: Auf der Aufgabenkarte erscheint dafür keine Live-Pille. Den Zustand zeigt die Bestätigungszeile ("is on it").
- Szenarionamen `pr`, `prrot`, `beitrag` statt `code` und `social`, weil es um die Aktion geht und nicht um die Sparte.
- Testgetrieben: Gemeinsame Logik (9 Tests), Route (6), Leiste (8). Beim letzten Umbau des Weckrufs (ohne Aufgabenbindung) habe ich Test und Code im selben Schritt geändert. Diesen Test habe ich also nicht rot gesehen.

## Szenarien und Zahlen

| | Vorher | Nachher |
|---|---|---|
| Knöpfe für den nächsten Schritt auf der Karte | 0 (LAB-200, 201, 202) | PR: "Merge"; Beitrag: "Publish now", "Reschedule" |
| Weg vom Ergebnis bis zur erledigten Aktion | Werkzeug wechseln (GitHub, Planer) oder dem Agenten schreiben. Ein Kommentar öffnet die erledigte Aufgabe wieder, auf der Karte steht danach nichts | 2 Klicks (Aktion, Confirm) in allen 7 Durchläufen, kein Werkzeugwechsel |
| Zeit von Confirm bis die Karte das Ergebnis zeigt | | 2,3 bis 3,0 s (Merge 2,50 / 2,52 / 2,53 s; Fehlschlag 2,39 / 2,42 / 3,05 s; Publish 2,35 s; Reschedule 2,55 s) |
| Fehlerfall: GitHub lehnt ab | | "Merge failed: Required check "test" is failing, so GitHub refused the merge." in Rot. Der Knopf "Merge" bleibt da, der PR bleibt offen, nichts ist halb erledigt (LAB-196, 201, 204) |
| Zustand nach Erfolg | | Merge-Knopf verschwindet (PR `merged`). Nach "Publish now" sind beide Knöpfe weg und der Zeitpunkt auch. Nach "Reschedule" steht "Scheduled for Thu, Dec 31, 10:00 AM" |
| Kosten des Agentenlaufs je Aktion | Kommentar weckt den Agenten ebenfalls (ein Lauf) | 1 Lauf, 2 700 Eingabe- und 180 Ausgabe-Tokens, 0,0108 $ (geskripteter Agent mit Abrechnungsattrappe; alle 9 erfolgreichen Aktionsläufe gleich) |
| Anfragen in 65 s Leerlauf, Aufgabe mit offenem PR | 4 (LAB-200) | 1 zusätzliche PR-Abfrage pro Minute (LAB-201: 1 in 65 s). Die Gesamtzahl schwankt mit dem Labor: Bei LAB-198 kamen 3 Wellen durch Herzschläge anderer Agenten, je etwa 20 Anfragen. Das hat mit der Mod nichts zu tun und kommt vorher genauso vor |
| Zeit bis die Seite ruht | 7,0 bis 7,8 s | 4,1 bis 7,1 s (Entwicklungsmodus, schwankt stark) |
| Konsolenfehler | der bekannte 404 aus K2 | derselbe, kein neuer |

## Screenshots

- Vorher: `webscale/docs/screenshots/m5-vorher-light-desktop-karte.png` (Beitrag ohne Knopf).
- Nachher hell, Desktop (LAB-202, Publish now): `m5-nachher-light-desktop-karte.png`, `-bestaetigen.png`, `-laeuft.png`, `-ergebnis.png`.
- Nachher dunkel, 390 px (LAB-205, Reschedule mit Notiz): `m5-nachher-dark-narrow-karte.png`, `-bestaetigen.png`, `-laeuft.png`, `-ergebnis.png`.

## Bewertung der Qualität

Der Mensch entscheidet jetzt auf der Karte, und die Karte sagt danach, was passiert ist, auch wenn es schiefging. Die Fehlermeldung kommt vom Agenten. Sie ist so gut wie das, was der Agent zurückschreibt. Der Auftrag verlangt einen kurzen Grund, und der geskriptete Agent liefert ihn. Mit echten Claude-Agenten habe ich diesen Weg noch nicht gemessen. Die Aktion selbst ist eine Werkzeugausführung, die Qualitätsfrage liegt im Rückmelden. Das ist der erste Punkt für eine Messung mit echtem Agenten.

## Offene Schwächen

- Antwortet der Agent nie, bleibt "is on it" bis zu 15 Minuten stehen. Danach erscheinen die Knöpfe wieder, ohne Hinweis, dass die letzte Bitte verfallen ist.
- Der Aktionslauf zeigt sich nicht als Live-Pille auf der Aufgabe (siehe Abweichungen).
- Die Leiste steht im Chat unter dem Ergebnis, nicht auf der Board-Karte. Auf dem Board bleibt es bei der Bilanz aus K4.
- Direktes Mergen durch Paperclip ohne Agent: offen, Vincents Entscheidung.
- Mail und veröffentlichte Seite haben keine eigenen Szenarien. Sie laufen über dasselbe `metadata.actions` wie der Beitrag.
