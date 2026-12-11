# Messung G2 Stufe B: Antworten aus Discord zurück in die Aufgabe (2026-12-11)

## Frage

Kommt die Antwort eines Menschen auf eine DM aus Stufe A dort an, wo sie hingehört, also in der ursprünglichen Aufgabe, unter seinem Namen, mit Wecken des Zuständigen? Und lässt sich eine Auswahlfrage mit einem Klick beantworten?

## Was gebaut ist

- Neue Tabelle `board_notify_messages`. Jede DM von `board-notify` wird dort mit Discord-Kanal, Nachrichten-ID, Empfänger, Aufgabe und gegebenenfalls Frage gespeichert. Die Migration `0515_curly_gressill.sql` legt nur die Tabelle an. Zurückdrehen geht mit `DROP TABLE board_notify_messages`.
- Antwort per Discord-Antwortfunktion auf eine solche DM: Sie wird als Kommentar des verknüpften Menschen in die Aufgabe gelegt. Danach wird der zuständige Agent geweckt, und der Mensch bekommt eine kurze Bestätigung ("Added to LAB-7."). Wer nicht verknüpft ist oder nicht der Empfänger der DM war, wird nicht abgefangen, die Nachricht geht den normalen Chatweg.
- Auswahlfragen mit genau einer Frage, Einfachauswahl und höchstens fünf Optionen bekommen Knöpfe in der DM. Ein Klick beantwortet die Frage über `answerQuestions` und die gleiche Zustellung an den Agenten wie in der Weboberfläche. Die Regeln, wer antworten darf (Adressat, nur Menschen, nicht der Ersteller), werden mit Paperclips eigener Prüfung angewandt. Der Mensch bekommt "Answered: Sachlich" zurück. Ist die Frage schon beantwortet, geändert oder für jemand anderen, sagt die Antwort das und verweist auf die Aufgabe.
- Bestätigungsanfragen (`request_confirmation`) bekommen bewusst keine Knöpfe. An ihnen hängen Werkzeugfreigaben und Geheimnisse, und Paperclip prüft diese nur auf dem vollen Weg. Sie bleiben als Text mit Link, und eine Antwort per Reply landet als Kommentar.
- Mehrere Fragen, Mehrfachauswahl oder mehr als fünf Optionen bleiben ohne Knöpfe, mit Link zur Aufgabe.

## Aufbau

- Hinweg im Labor: eigenes PAPERCLIP_HOME, Port 3199, eingebettete Datenbank, nachgebautes Discord auf Port 3299, das jetzt auch Nachrichten-IDs und Knöpfe protokolliert. Skript `webscale/lab/messagecheck.mjs --only frage,ergebnis`.
- Rückweg: Das Labor kann das Discord-Gateway nicht nachbauen, denn dessen Adresse ist in Paperclip fest. Der Rückweg wird deshalb mit Paperclips eigenem Testaufbau für Chat-Kanäle gemessen (`server/src/__tests__/chat-channels/board-notify-answers.integration.test.ts`). Er arbeitet mit echter Datenbank, echtem Chat-Dienst und echtem Discord-Eingang (`processMessage`, `handleAction`); nur die Discord-Verbindung ist nachgebaut.

## Vorher

| Weg | Ergebnis |
|---|---|
| Frage-DM (Labor, Stufe A, LAB-258) | Text mit "1. Locker", "2. Sachlich", keine Knöpfe |
| Gesendete DMs | nirgends gespeichert, eine Antwort hat keinen Bezug |
| Antwort auf eine DM (Testaufbau ohne die neuen Haken) | kein Kommentar in der Aufgabe, kein Wecken; laut Erkundung entsteht eine neue Discord-Aufgabe |
| Klick auf einen Knopf (Testaufbau ohne die neuen Haken) | Frage bleibt offen |

## Nachher

| Weg | Ergebnis |
|---|---|
| Frage-DM (Labor, LAB-271) | Text wie vorher plus Knöpfe "Locker" und "Sachlich", deren IDs die Frage und die Position nennen; 0,09 s bis zur DM; 1 Lauf |
| Ergebnis und Done (Labor, LAB-272) | 2 DMs wie in Stufe A, ohne Knöpfe |
| Gespeicherte DMs | jede DM eine Zeile mit Nachrichten-ID, Empfänger und Aufgabe, die Frage mit ihren Option-IDs |
| Antwort auf eine DM | genau 1 Kommentar in der ursprünglichen Aufgabe, Autor ist der verknüpfte Mensch; genau 1 Weckruf an den Zuständigen mit `issue_commented` und der Kommentar-ID; dieselbe Discord-Nachricht ein zweites Mal ergibt keinen zweiten Kommentar |
| Klick auf "Sachlich" | Frage `answered`, beantwortet vom verknüpften Menschen, Antwort `tone: b` |

## Tests

| Prüfung | Ergebnis |
|---|---|
| board-notify (Knöpfe, Speichern, Antwort, Klick, Ablehnungen) | 46 Tests; die neuen waren zuerst rot |
| Rückweg mit echter Datenbank und echtem Chat-Eingang | 2 Tests grün, ohne die beiden Haken beide rot |
| Discord-Suiten (Modals und Veröffentlichungen, Einrichtung und Befehle, Gateway, Befehlsregistrierung), gemeinsamer Kern, Slack-Interaktionen | 231 Tests grün |
| `typecheck-layers` | Exit 0, keine TS-Fehler |

Die Oberfläche von Paperclip ändert sich in dieser Stufe nicht. Deshalb gibt es keine neuen Screenshots. Die Antwort erscheint als gewöhnlicher Kommentar des Menschen.

## Grenzen dieser Stufe

- Die Bestätigung an den Menschen öffnet den DM-Kanal neu, wie jede DM aus Stufe A.
- Die Erkennung doppelter Antworten lebt im Speicher. Discord liefert eine Nachricht über das Gateway nur einmal live, der Schutz gilt Wiederholungen innerhalb eines Prozesses.
- Nur Discord. Chat in Paperclip und Mail folgen mit Stufe C.
