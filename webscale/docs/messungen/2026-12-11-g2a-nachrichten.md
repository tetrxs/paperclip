# Messung G2 Stufe A: Agenten schreiben von sich aus (2026-12-11)

## Frage

Erreicht ein Ergebnis, ein Problem, ein Lagebericht oder eine offene Frage eines Agenten den verantwortlichen Menschen auf seinem Kanal, ohne ihn zu fluten und ohne zusätzlichen Lauf?

## Was gebaut ist

- Ein Agent markiert einen Kommentar mit `messageKind` (`result`, `problem`, `status`). Das Feld landet im Ereignis `issue.comment.created`; bei Menschen wird es nicht weitergegeben.
- Eine Fragekarte eines Agenten für einen Menschen (`ask_user_questions`, `request_confirmation`) löst das neue Ereignis `issue.interaction.created` aus.
- `board-notify` stellt beides als Discord-DM zu, mit Agent, Aufgabe, Text oder Frage samt nummerierten Optionen und Link.
- Takt: Ein Lagebericht pro Aufgabe und Person in 10 Minuten. Weitere werden gesammelt und am Ende des Fensters als eine Nachricht geschickt ("7 updates", mit dem neuesten Text). Ergebnisse, Probleme und Fragen gehen sofort raus. Höchstens 6 solcher Nachrichten pro Aufgabe und Person in einer Stunde, der Rest wird nur protokolliert.
- `skills/paperclip/SKILL.md` erklärt den Agenten, wann sie schreiben und wann nicht. Die veraltete Aussage, Erwähnungen wecken nicht, ist korrigiert.

## Aufbau

- Labor mit eigenem PAPERCLIP_HOME, Port 3199, eingebetteter Datenbank, local_trusted, nachgebautes Discord auf Port 3299, Board-Konto verknüpft (`discord-link.mjs`).
- Skript `webscale/lab/messagecheck.mjs`, geskripteter Agent Paul, sechs Aufgaben nacheinander.

| Szenario | Was der Agent tut |
|---|---|
| frage | Fragekarte "Welcher Ton passt zum Beitrag?" mit Locker und Sachlich, dann in_review |
| ergebnis | Nachricht `result`, dann done |
| problem | Nachricht `problem`, dann done |
| kommentar | gewöhnlicher Kommentar, dann done |
| lage | acht Lageberichte hintereinander, dann done |
| flut | zwanzig Problemnachrichten, dann done |

## Vorher (Code von `webscale/2026.1207`, LAB-252 bis 257)

| Szenario | DMs | Inhalt |
|---|---|---|
| frage | 0 | nichts, der Mensch erfährt von der Frage nur in Paperclip |
| ergebnis, problem, kommentar, lage, flut | je 1 | nur "Done", der Text des Agenten kommt nicht an |

## Nachher (LAB-258 bis 263, mit 10,5 Minuten Warten auf das Bündel)

| Szenario | DMs | Inhalt | Sekunden bis zur DM | Läufe |
|---|---|---|---|---|
| frage | 1 | "Paul asks on LAB-258 ...", Frage, "1. Locker", "2. Sachlich" | 0,10 | 1 |
| ergebnis | 2 | "Paul, result on ..." mit Text, dann "Done" | 0,06 | 1 |
| problem | 2 | "Paul, problem on ..." mit Text, dann "Done" | 0,07 | 1 |
| kommentar | 1 | nur "Done", der gewöhnliche Kommentar bleibt still | | 1 |
| lage | 3 | ein Lagebericht sofort, "Done", nach 10 Minuten "Paul, 7 updates on ..." mit dem neuesten Stand | 0,06 | 1 |
| flut | 7 | 6 Problemnachrichten, dann "Done"; 14 zurückgehalten | 0,05 | 1 |

- Jede Aufgabe kostet genau einen Lauf, auch mit Nachrichten. Eine Nachricht weckt niemanden.
- Kein Szenario schickt eine Nachricht doppelt.

## Links

Die ersten beiden Messungen hatten keine Links in den DMs, weil das Labor keine öffentliche Adresse kannte. Das betraf auch die Benachrichtigungen aus K7. Seit `lab.sh` `PAPERCLIP_PUBLIC_URL` auf die Laboradresse setzt, trägt jede DM ihren Link (Lauf LAB-265 bis 270: alle sechs Szenarien mit Link, Frage mit Optionen, 0,04 bis 0,25 s bis zur DM). Für Vincents Server steht in `webscale/ops/README.md`, woher die Adresse kommt und wie man sie prüft.

## Tests

| Prüfung | Ergebnis |
|---|---|
| board-notify (Erkennen, Text, Takt, Bündel, Obergrenze, Frage lesen) | 28 Tests, vorher 7 rot |
| Kommentarweg mit echter Datenbank: `messageKind` kommt bei Agenten ins Ereignis, bei Menschen nicht | grün, ohne die neue Zeile rot |
| Ereigniszuordnung `issue.thread_interaction_created` | grün |
| board-notify, Kommentar- und Aktivitätsrouten, alle Module | 1158 Tests grün |
| `typecheck-layers` | Exit 0, keine TS-Fehler |
| Screenshots der Frage-Aufgabe, hell und dunkel, Desktop und schmal | keine neuen Konsolenfehler; die Aufgabenseite fragt bei jeder Aufgabe nach einem Plan-Dokument und bekommt 404, wenn es keins gibt (Paperclip, schon vorher) |

Screenshots: `webscale/docs/screenshots/g2a-frage-*.png`. Die Oberfläche ändert sich in dieser Stufe nicht.

## Grenzen dieser Stufe

- Takt und Bündel leben im Speicher. Ein Neustart vergisst das Fenster und ein noch nicht gesendetes Bündel.
- Zustellung nur per Discord-DM. Chat in Paperclip und Mail über AgentMail folgen mit Stufe C.
- Antworten aus Discord fließen noch nicht zurück. Das ist Stufe B. Die Erkundung zeigt: Antworten kommen über das Gateway an, und eine Antwort auf die DM landet heute in einer neuen Discord-Aufgabe statt in der ursprünglichen. Für Bestätigungsanfragen hat Paperclip auf Discord keine Knöpfe.
