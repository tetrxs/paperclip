# Messung M4 Medien-Karten (2026-12-11)

Branch: `feat/media-cards`. Labor wie bei M1 bis M3, dazu:
- Neues Szenario `measure.mjs medien`: Mia meldet einen Screenshot-Befehl und lädt dann echte Dateien aus `webscale/lab/fixtures/` hoch: Screenshot (PNG), Banner in zwei Fassungen (`banner-v1.png`, `banner-v2.png`), Monatsbericht (PDF, eine Seite) und einen Clip (MP4, 2 s). `fake-claude.mjs` kann dafür jetzt `{"attachment": {"file": "bericht.pdf", ...}}`.
- Prüfskript `webscale/lab/mediacheck.mjs --task LAB-190`: Es öffnet die Aufgabe, scrollt einmal durch den Chat und zählt für jeden Anhang, ob er ohne Klick zu sehen ist. Als sichtbar zählt ein Bild ab 120 px Breite, ein Videoplayer ab 200 px Breite und eine PDF-Vorschau ab 200 px Höhe. Dazu misst es die Klicks, bis man beide Bannerfassungen gesehen hat, prüft, ob der Regler auf die Tastatur reagiert, und erfasst Ladezeit, übertragene Bytes der Anhänge, Anfragen und Konsolenfehler. Der Browser läuft im neuen Headless-Modus (`channel: "chromium"`), weil nur der den eingebauten PDF-Betrachter hat.

Aufgaben: LAB-188 und LAB-189 (erster Satz Testdateien), LAB-190 und LAB-191 (korrigierte Testdateien, siehe unten). Läufe, Tokens und Kosten des Szenarios: 2 Aufgaben, 2 Läufe, beide erledigt, 15 200 Eingabe- und 988 Ausgabe-Tokens, 0,03 $ pro Aufgabe (geskripteter Agent, nur Abrechnungsattrappe). Die Mod ändert daran nichts, sie betrifft nur die Anzeige.

## Was es vorher schon gab

Bilder einer Lauf-Gruppe stehen als Kacheln im Chat (`TaskChatImageGrid`), und ein Klick öffnet die Galerie. PDF und Video stehen nur als Zeile mit Dateiname, Größe, „Öffnen“ und „Herunterladen“. Das Video hat dabei ein briefmarkengroßes Standbild, abspielen kann man es erst in der Galerie. Einen Vergleich von zwei Fassungen gibt es nicht: In der Galerie sieht man immer nur ein Bild.

## Was neu ist

- **PDF**: Unter der Zeile steht die erste Seite im eingebauten Betrachter des Browsers (`<object>` auf die Inhaltsroute, ohne Werkzeugleiste, seitenbreit). Fehlt der Betrachter, steht dort ein Link. Die Vorschau lädt erst, wenn sie bis auf 400 px an den sichtbaren Bereich herankommt. Ein langer Verlauf mit vielen PDFs lädt beim Öffnen also nicht alle. Keine neue Bibliothek.
- **Video**: Unter der Zeile steht ein Player, der direkt im Chat spielt. Vorab lädt er nur die Metadaten (`preload="metadata"`).
- **Vergleich**: `pairBeforeAfter` (`ui/src/lib/media-pairs.ts`) findet zwei Fassungen desselben Bildes am Dateinamen. Erkannt werden before/after, vorher/nachher, old/new, alt/neu und v1, v2, v3 als eigenes Wort. Bei mehr als zwei Nummern werden die zwei neuesten verglichen. Statt zweier Kacheln zeigt `BeforeAfterSlider` beide Fassungen übereinander mit einem Trenner. Der Regler ist ein echtes Bereichselement, also mit Pfeiltasten, Pos1/Ende und Touch bedienbar. Die Beschriftungen „Before · banner-v1.png“ und „After · banner-v2.png“ öffnen die jeweilige Fassung in der Galerie.
- **Bilanz**: PDFs zählen auf Karten als eigene Zahl („1 PDF“) statt unter „attachments“ (Server `issue-outcomes.ts`, Typ `IssueOutcomeSummary.attachments.pdfs`, Anzeige `outcome-label.ts`). Antwortet ein älterer Server ohne die Zahl, bleibt es beim alten Text.

## Abweichungen vom Plan

- Anhänge haben kein Metadatenfeld `replacesAttachmentId`. Ein neues Feld wäre eine Schemaänderung, und die soll ohne Rückfrage nicht passieren. Die Paarung liest deshalb nur Dateinamen. Wer Fassungen ohne solche Namen hochlädt, bekommt weiter zwei Kacheln.
- Plan Punkt 3, die Vorschau des Screenshots an der Stelle des Werkzeugaufrufs, ist nicht gebaut. Der hochgeladene Screenshot steht schon ohne Klick in der Bildgruppe desselben Laufs (5 von 5 sichtbar). Der Werkzeugaufruf steckt im eingeklappten „More run output“. Eine zweite Kopie dort würde den Chat nur länger machen, ohne etwas zu zeigen, was man nicht schon sieht.
- Testgetrieben: Paarung (7 Tests), Regler und Vorschauen (4), Einbau in Dateizeile (3) und Bildgruppe (2), Bilanz (Server 2 Dateien, UI 1 neuer Test). Alle waren erst rot, dann grün.

## Szenarien und Zahlen

| | Vorher | Nachher |
|---|---|---|
| Medien ohne Klick sichtbar | 3 von 5 (nur Bilder) in allen 4 Läufen (hell und dunkel, 1440 und 420 px) | 5 von 5 in allen 7 Läufen (LAB-188, LAB-189, LAB-190; hell und dunkel, 1440 und 420 px) |
| Größe PDF-Vorschau (1440 / 420 px) | keine | 638 × 318 / 368 × 318 px |
| Größe Videoplayer (1440 / 420 px) | Standbild von etwa 40 px, Player erst in der Galerie | 638 × 359 / 368 × 207 px, spielt im Chat |
| Klicks, bis beide Bannerfassungen gesehen sind | 4 (Kachel öffnet die Galerie, dann 3 Schritte), nie beide gleichzeitig | 0. Beide stehen übereinander, der Regler verschiebt den Trenner |
| Regler mit Tastatur | | 10 × Pfeil links: Trenner von 50 % auf 40 % (alle 7 Läufe) |
| Abgeschnittene Bilder (Kachel mit `object-cover`) | 3 | 1 (der Screenshot, der weiter als Kachel steht) |
| Übertragene Anhänge beim Öffnen | 44 KB (LAB-188), 29 KB (LAB-190) | 67 KB (LAB-188), 52 KB (LAB-190): plus das PDF (20 KB) und die Video-Metadaten |
| Zeit bis die letzte Nachricht steht | 6,1 bis 7,5 s | 6,1 bis 7,1 s, kein messbarer Unterschied (Labor läuft im Entwicklungsmodus mit Vite, daher die hohen Werte auf beiden Seiten) |
| API-Anfragen beim Öffnen | 143 bis 148 | 147 bis 149 |
| Konsolenfehler | der bekannte 404 aus K2 | derselbe, kein neuer |

Volle UI-Suite: 643 Dateien, 7629 Tests grün, 1 übersprungen. `tsc` der UI sauber, Server-Typprüfung in Schichten mit Exit 0. Server-Tests zur Bilanz 8 von 8.

## Screenshots

- Vorher, Bildgruppe: `webscale/docs/screenshots/m4-vorher-bilder-light-desktop.png`
- Nachher, Vergleich: `m4-nachher-vergleich-light-desktop.png`, `m4-nachher-vergleich-dark-narrow.png`
- Nachher, PDF: `m4-nachher-pdf-light-desktop.png`, `m4-nachher-pdf-dark-narrow.png`
- Nachher, Video: `m4-nachher-video-light-desktop.png`, `m4-nachher-video-dark-narrow.png`

## Bewertung

Ein Mensch sieht jetzt alles, was der Agent geliefert hat, beim Durchscrollen, ohne Download und ohne Galerie. Bei zwei Fassungen sieht er den Unterschied an einer Stelle. Das gilt für jede Arbeit, ob Grafik, Bericht, Rechnung oder Oberfläche. Der Preis sind etwa 20 KB mehr pro PDF beim Öffnen, und das nur, wenn das PDF in der Nähe des sichtbaren Bereichs steht.

## Gefunden und behoben

- Mein erster Satz Testdateien hatte schräge Schrift: Bei ImageMagick heißt `-annotate +60,200` Scherung, nicht Position. Die Oberfläche war in Ordnung. Ich habe die Testdateien neu erzeugt und das Szenario wiederholt (LAB-190, LAB-191).

## Offene Schwächen

- Die Paarung braucht sprechende Dateinamen (siehe Abweichungen).
- Beide Fassungen werden auf die Breite des Chats gestreckt. Kleine Bilder (hier 480 px) werden dabei hochskaliert und etwas weich.
- Bildkacheln schneiden weiter mit `object-cover` zu. Das ist eine bestehende Gestaltungsentscheidung von `ArtifactPreview`, die ich nicht angefasst habe.
- Browser ohne PDF-Betrachter, etwa manche Mobilbrowser, sehen nur den Link. Auf iOS zeigt Safari in `<object>` meist nur die erste Seite als Bild, was hier reicht.
- Das Video-Standbild in der Zeile und der Player darunter zeigen dasselbe Bild doppelt. Die Zeile bleibt wegen „Öffnen“ und „Herunterladen“.
