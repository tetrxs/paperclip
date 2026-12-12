# Messung: offene Punkte M3, M5, A1, G3 L1 (2026-12-12)

Branch: `feat/open-points-and-ideas`, Labor A (Port 3199) und für L1 Labor B (Port 3399), beide mit dem Stand dieses Branches neu gestartet.

## M3: Wartegrund für Budget und Monitor

Die Laborszenarien für zwei Gründe fehlten bisher. `waiting.mjs` legt jetzt zehn Fälle an:
- **Budget:** Laboragent Kasse mit 1 Cent Monatsbudget arbeitet vier Werkzeugschritte ab, Paperclip pausiert ihn fürs Budget.
- **Monitor:** Sara hat eine Aufgabe in Arbeit und plant eine Nachschau in zwei Stunden. Paperclip erlaubt einen Monitor nur auf einer Aufgabe in Arbeit oder in Prüfung, deshalb legt das Skript sie mit `in_progress` an.

`waitcheck.mjs` gegen Runde `iv05j` (LAB-437 bis LAB-446):

| Ansicht | Karte nennt den Grund | Seite nennt den Grund | Konsolenfehler |
|---|---|---|---|
| hell, 1440 | 10/10 | 10/10 | 0 |
| dunkel, 1440 | 10/10 | 10/10 | 0 |
| hell, 390 | 10/10 | 10/10 | 0 |
| dunkel, 390 | 10/10 | 10/10 | 0 |

Die neuen Fälle lesen sich so: "Budget used up: Kasse is paused" und "Next check at 04:40 PM". Am Produkt war dafür nichts zu ändern.

Die erste Runde zeigte bei Freigabe und Frage nur "Mia is paused". Das stimmt, war aber nicht die Frage: Mia hängt im Labor (siehe unten). Beide Fälle laufen jetzt auf Sara.

## M5: Bitte ohne Antwort

Gebaut: Bleibt eine Bitte (etwa "Publish now") länger als 15 Minuten ohne Antwort, steht auf der Karte "Publish now requested 20 min ago, no answer from Sara yet. You can ask again." Die Knöpfe sind wieder da.

Messung: `measure.mjs aktionen --count 3 --swap Mia:Sara` (3/3 erledigt, ein Lauf pro Aufgabe), dann `unanswered.mjs --task LAB-453 --minutes 20` und `resultcardcheck.mjs`:

| | |
|---|---|
| Hinweis sichtbar | ja, hell und dunkel, 1440 und 390 Pixel breit, schmal umbrochen |
| Knöpfe wieder da | "Publish now", "Reschedule" |
| Neu fragen | zwei Klicks, 2,3 s bis "Published." |
| Konsolenfehler | 0 (ohne den bekannten 404 der Aufgabenseite) |

Labor: Der Fake-Agent hatte Aktionsschritte unter demselben Schlüssel wie die Aufgabenschritte gemerkt. In einer fortgesetzten Sitzung übersprang er sie deshalb und meldete nichts zurück. Jetzt hat jede Aktion pro Lauf einen eigenen Schlüssel. Ein Produktfehler war das nicht: Paperclip weckte den Agenten richtig mit dem Auftrag.

## A1: Palettenfarbe im Standard-Avatar

Ein gebauter Avatar trägt die Hauptfarbe der Agentenpalette als Kleidung (People, Peeps) oder Grundfarbe (Roboter), außer jemand hat im Baukasten selbst eine gewählt. Gilt im Server-Bild, in der Bildadresse und in den Vorschauen des Baukastens. Tests: shared 15/15, Server-Avatare 17/17 und `agent-profile-avatar` 8/8, UI 19/19. Screenshot der Agentenliste hell und dunkel, breit und schmal: Kleidung in der jeweiligen Agentenfarbe, keine Konsolenfehler.

## G3 L1: Learning landet in der laufenden Aufgabe

Gebaut: Legt eine Partnernachricht beim Empfänger eine neue Gesprächsaufgabe an, und arbeitet der angesprochene Agent im gekoppelten Projekt an genau einer anderen Aufgabe, kommt dort zusätzlich ein Hinweis hinein: wer geschrieben hat, Link auf das Gespräch, das Zitat (bis 600 Zeichen) und "Answer in the conversation task, not here." Kein Weckruf. Sind es keine oder mehrere laufende Aufgaben, bleibt es beim Gespräch. Damit ist die offene Frage aus der Idee ("woran erkennt man die laufende Aufgabe sicher") beantwortet: nur wenn es genau eine gibt.

`lernen.mjs` (zwei Labore, zwei geteilte Agenten pro Seite, zwei Pläne parallel):

| | |
|---|---|
| Learning beim richtigen Emil | 0,2 s und 0,3 s |
| Hinweis im laufenden Plan der Gegenseite | ja, beide Richtungen, nach 0,7 s und 0,8 s |
| Notizen blieben daheim | ja |
| Chefs gestört | 0 und 0 |
| beide Pläne fertig | nach 6,5 s |

Tests: `federation.test.ts` 20/20 (zwei neue).

## Kleinkram

- Kopieren des Einladungscodes nutzt jetzt den gemeinsamen Helfer `copyTextToClipboard` (Fallback ohne sichere Verbindung, kein unbehandelter Fehler). Test `clipboard-usage` grün.
- Commit `27a74e9f1` heißt "document federation and agent-updates routes in OpenAPI", enthält aber auch den Avatar-Baukasten. Ohne Force-Push nicht zu trennen, steht in der Übergabe.

## Befund: Agent hängt für immer in "pausing"

Mia hängt seit LAB-226 im Lebenszyklus-Zustand `pausing`, über 500 Versuche, Grund `legacy_stop_unproven`. Ursache ist ein Lauf, der 0,16 s nach dem Start abgebrochen wurde (`continuation_task_ownership_changed`), bevor er einen Prozess hatte. Paperclip verlangt für den Stopp einen Beweis (Prozessnummer, bestätigter Abbruch). Den kann es für einen Lauf ohne Prozess nie geben. Folge: Der Agent lässt sich nicht mehr fortsetzen, neue Aufgaben werden mit "can't run right now" blockiert.

Das ist Paperclips eigener Code (`server/src/services/agent-execution-stop.ts`) und mit Absicht vorsichtig. Ich habe ihn nicht geändert, weil ein falscher "Stopp bewiesen" einen noch laufenden Prozess übersehen könnte. Kandidat für einen Hinweis an Paperclip. Im Labor umgehen wir Mia mit `measure.mjs --swap Mia:Sara`.
