# Ideen: Paperclip ausbauen

Stand 2026-12-11, zweite Runde mit Vincents Auswahl. Paperclip dient nicht nur Software-Agenten, sondern jeder Art von Agentenarbeit: Social-Media-Kanäle, Recherche, Verwaltung, Webscale-Kunden. Jede Idee muss deshalb für beliebige Arbeit taugen. Code ist ein Spezialfall, kein Ausgangspunkt.

Alles wird direkt in diesem Fork gebaut, Plugins nutzen wir nicht mehr (ADR 0001). Die Spalte "Wo" ist historisch: **Patch** heißt Kern von Paperclip, **Plugin** heißt eigenes Modul oder eigene Seite im Fork. "Basis" nennt, was Paperclip schon mitbringt.

## Klein (Stunden), Freigabe Vincent 2026-12-11: alle bauen

Plan: `plan/2026-12-11-kleine-mods/`. K1 ist erledigt.

| Nr | Idee | Was man sieht | Wo | Basis in Paperclip |
|---|---|---|---|---|
| K1 | Wartungsmodus | Knopf "Nach laufenden Läufen anhalten": laufende Arbeit endet sauber, neue startet nicht. Banner zeigt, wie viele noch laufen. Für Updates, Patches, Feierabend | Patch | Agenten pausieren gibt es, bricht aber laufende Läufe ab |
| K2 | ✅ erledigt 2026-12-11: Live-Status auf Karten | Punkt in der Agentenfarbe pulsiert, eine Zeile "Emil: pnpm test", "Mia: Entwurf für Instagram", "Ruft Notion auf" | Patch | Laufprotokoll, Werkzeug-Taxonomie |
| K3 | ✅ erledigt 2026-12-11: Agentenfarben und Avatare | Jeder Agent hat feste Farbe und Bild, gleich in Chat, Board, Läufen, Kopfzeilen | Patch | Feld `icon` am Agenten |
| K4 | ✅ erledigt 2026-12-11: Ergebnis-Bilanz auf Karten | Unten auf der Karte, was rauskam: "3 Entwürfe, 1 Link", "4 Dateien +120 −30", "2 Freigaben offen", Kosten | Patch | Arbeitsergebnisse (`issue_work_products`), Diffs aus Patch 0003, Kosten |
| K5 | ✅ erledigt 2026-12-11: Ergebnis-Chips im Chat | Grün oder rot pro Werkzeugaufruf mit Ergebnis: "Post geplant", "Mail gesendet", "HTTP 404", "212 Tests bestanden" | Patch | Werkzeugzeilen mit Status |
| K6 | ✅ erledigt 2026-12-11: Kosten pro Lauf | Im Chat an jedem Lauf "0,42 €", auf der Karte Summe der Aufgabe | Patch | Kostensumme auf der Aufgabenseite (`issueTreeCostSummary`), `cost_events` |
| K7 | ✅ erledigt 2026-12-11: Benachrichtigungen | Nachricht an dich (Discord-DM) bei: Freigabe nötig, blockiert, fehlgeschlagen, fertig. Pro Ereignis an- und abschaltbar | Plugin, falls Paperclip es nicht schon kann | Discord-Anbindung in Paperclip (`chat-discord`), Freigaben |
| K8 | ✅ erledigt 2026-12-11: Freigaben sichtbar machen (neu) | Offene Freigaben als Zähler in der Seitenleiste und als Banner auf der Karte. Wichtig bei Social Media: nichts geht raus ohne dein Ok | Patch | Freigaben (`approvals`, `issue_approvals`) |

## Mittel (1 bis 3 Tage), Freigabe Vincent 2026-12-11: M1 bis M5 bauen

| Nr | Idee | Was man sieht | Wo |
|---|---|---|---|
| M1 | ✅ erledigt 2026-12-11: Leitstand | Vollbild, eine Kachel pro Agent: was er gerade tut, Ampel, Kosten heute, offene Freigaben. Für den zweiten Monitor | Plugin (eigene Seite) oder Patch |
| M2 | ✅ erledigt 2026-12-11: Übergabe-Zeitleiste | Balken pro Aufgabe: wer hatte sie wann, wo hat sie gewartet | Patch |
| M3 | ✅ erledigt 2026-12-11: "Warum wartet das?" | Blockierte Aufgaben nennen ihren Grund: Teilaufgabe, Freigabe, Budget, Termin | Patch |
| M4 | ✅ erledigt 2026-12-11: Medien-Karten (vorher Screenshot-Galerie) | Bilder, Videos, PDFs, Screenshots, die ein Agent erzeugt, erscheinen im Chat als Vorschau. Vorher/Nachher-Regler bei Bildern und Oberflächen | Patch |
| M5 | ✅ erledigt 2026-12-11: Ergebnis-Karten (vorher PR-Karte) | Ein Ergebnis außerhalb von Paperclip als Karte mit Live-Status und Knopf: Pull Request (Mergen), geplanter Post (Jetzt posten, Verschieben), versendete Mail, veröffentlichte Seite | Patch, Abfrage per Plugin |
| M6 | ✅ erledigt 2026-12-11: Ordnung in der Navigation (Vincent 2026-12-11) | Oben genau drei feste Punkte: Dashboard, Tasks, Eingang. Der Knopf "New task" oben links fällt weg. Agenten, Leitstand und Weiteres bleiben unter "More". Statt "Recents" steht unten "Projects": Ordner sind Projekte, darunter ihre Aufgaben in der Farbe ihres Status wie im Board, ein Klick öffnet die Aufgabe | Patch, UI |
| M7 | ✅ erledigt 2026-12-11: Ein Eingang für alles (Vincent 2026-12-11) | Inbox und Approvals werden ein Ort. Dort landet nur, was einen Menschen wirklich braucht: Freigaben, Fragen der Agenten, Probleme, Ergebnisse. Einheitlicher Stil. Vincent lässt offen, welcher Name bleibt; Vorschlag: "Inbox", weil auch Fragen und Nachrichten aus G2 dort landen | Patch, UI |
| M8 | ✅ erledigt 2026-12-11: Dashboard für jede Art von Arbeit (Vincent 2026-12-11) | Ein festes, schönes Dashboard im Stil von Paperclip, das auch für Buchhaltung oder Social Media taugt, nicht nur für Software. Optional oben rechts Vorlagen für verschiedene Arbeitsweisen. Die von Agenten gebauten Dashboards (`propose_dashboard_changes`) werden geparkt: abgeschaltet hinter einem Schalter, nicht gelöscht, jederzeit zurückholbar | Patch, UI |

## Groß, Auswahl Vincent 2026-12-11

| Nr | Idee | Was man sieht | Wo |
|---|---|---|---|
| G1 | Einfrieren (ersetzt Replay und "Eingreifen mitten im Lauf") | Ein Pauseknopf hält alles an, ohne etwas abzubrechen: laufende Läufe stoppen an einer sicheren Stelle, ihre Sitzung, Dateien, Arbeitsbereiche und offenen Dienste bleiben erhalten. Danach lässt sich Paperclip oder der ganze Server neu starten, und "Fortsetzen" macht jeden Lauf genau dort weiter. Auch Agenten mit Leitungsrolle können "Stopp" sagen. Stufe 1 ist der Wartungsmodus (K1). Erledigt: Stufe A, Wartungsmodus übersteht einen Neustart; Stufe B, Pausieren friert ein und Fortsetzen macht in der gespeicherten Sitzung weiter (Messung 2026-12-11); Stufe C, Leitung friert ihre Berichtslinie ein und hebt den Stopp selbst wieder auf (Messung 2026-12-11). Offen: sichere Stelle für laufende Werkzeuge (120 s) | Patch, tief im Lauf-Lebenszyklus |
| G2 | ✅ erledigt 2026-12-11 (Stufen A, B, D): Gespräch statt Funkstille | Agenten können von sich aus schreiben: an Menschen über Discord und an andere Agenten, während einer Aufgabe. Ergebnisse, Fragen mit Antwortmöglichkeiten, Probleme, kurze Lageberichte, wenn der Agent es für angebracht hält. Ereignisgesteuert (fertig, blockiert, Frage offen, Meilenstein), kein Abfragen im Sekundentakt. Antworten fließen zurück in die Aufgabe und wecken den Agenten. Allgemeine Fähigkeit von Paperclip, keine Sonderregeln für einen bestimmten Agenten. Erledigt: Stufe A, Nachrichten und offene Fragen der Agenten gehen als DM an den Verantwortlichen, getaktet und gedeckelt (Messung 2026-12-11). Erledigt: Stufe B, Antworten auf diese DMs landen als Kommentar in der Aufgabe und wecken den Agenten, Auswahlfragen haben Knöpfe (Messung 2026-12-11). Erledigt: Stufe D, Agenten untereinander per Erwähnung, Unteraufgabe und Fragekarte kommen in 3 bis 4 Sekunden ans Ziel (Messung 2026-12-11). Zurückgestellt: Stufe C bevorzugter Kanal und Ruhezeiten. Gestrichen: Mail und Chat in Paperclip | Patch, Kern von Paperclip |
| G3 | Verbund: Agenten über Paperclip-Server hinweg (Vincent 2026-12-11) | Pro Projekt, nicht für die ganze Instanz, verbindet man sich mit einem oder mehreren anderen Paperclip-Servern. Deren Agenten erscheinen bei mir wie zusätzliche Agenten, eindeutig benannt (Kürzel des Servers plus Name, intern IDs, weil viele ihren Chef gleich nennen). Ausgetauscht werden nur Nachrichten zwischen Agenten, keine Dokumente, kein Code, keine Daten. Jeder bleibt auf seiner Seite. Sicherer Kanal auch für Server hinter Tailscale oder Firewall, ohne IP-Adressen einzutippen. Regeln gegen Endlosschleifen. Voraussetzung: G2 funktioniert auf einem Server zuverlässig. Erst Konzept mit Laborversuchen (Zeitersparnis, Ergebnis, UI, Technik, Verbindungsaufbau, weitere Vorteile), dann Vincents Ok | Kern, neu. Gebaut nach Vincents Go (2026-12-12): Kopplung Projekt mit Projekt per Code, Kollegen von außen, Gesprächsaufgaben mit Links und Dateien, Reiter Partners. Messung `webscale/docs/messungen/2026-12-12-g3.md`, Entscheidungen E1 bis E20 im Konzept. Abholen hinter Firewall gebaut (`webscale/docs/messungen/2026-12-12-g3-abholen.md`). Weiterleitung enger gefasst (E26). Offen: Messung mit echten Agenten |

Zurückgestellt: Organigramm, Wirkung zurückspielen, Abläufe als Vorlage, Gedächtnis pro Projekt. Gestrichen: Replay, Live-Vorschau des Ergebnisses, Kalender für Posts, Vorschau wie veröffentlicht, Markenstimme (zu speziell).
