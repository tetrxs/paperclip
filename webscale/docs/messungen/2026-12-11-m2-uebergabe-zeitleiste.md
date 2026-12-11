# Messung M2 Übergabe-Zeitleiste (2026-12-11)

Branch: `feat/handoff-timeline`. Labor wie bei M1, dazu zwei Skripte:
- `webscale/lab/timeline-truth.mjs LAB-173:pruefung …` schreibt die Wahrheit direkt aus der Datenbank. Sie enthält, wer an der Aufgabe gelaufen ist und wie lange (`heartbeat_runs`), wie lange sie in Prüfung oder blockiert stand (Statuswechsel, abzüglich der Zeit mit laufendem Lauf), und die Gesamtdauer bis „erledigt“. Die Oberfläche liest dagegen den Aktivitätsverlauf und die Laufliste über die API, also eine andere Quelle.
- `webscale/lab/timelinecheck.mjs --truth <datei>` öffnet jede Aufgabe im Browser, liest die Abschnitte der Zeitleiste (`data-segment-kind`, `data-agent-id`, `data-ms`, `data-reason`) und vergleicht sie mit der Wahrheit (Toleranz 1 s). Geprüft werden Arbeitszeit pro Agent, Reihenfolge der Agenten, Gesamtdauer, Prüf- und Blockiert-Zeit und ob jede Wartezeit einen Grund hat.

Szenarien mit je 2 Durchläufen über `measure.mjs`:
- `pruefung` (Mia übergibt an Paul): LAB-173 und LAB-174
- `leitung` (Lena mit drei Teilaufgaben): LAB-175, LAB-176 und die Teilaufgabe LAB-177
- `freigabe` (Freigabe sofort erteilt): LAB-183 und LAB-184
- `blockiert` (Sara kommt nicht weiter): LAB-185 und LAB-186
- dazu `freigabe --hold-approvals` mit einer Freigabe, die erst nach 45 s erteilt wurde: LAB-187

Paul war seit M3 pausiert. Für `pruefung` habe ich ihn wieder aufgenommen.

## Was es vorher schon gab

Im Chat steht bei jeder Nachricht eine relative Zeit („6m ago“). Wer die Aufgabe wann hatte, wie lange gearbeitet und wie lange gewartet wurde, zeigt die Seite nicht. Man muss Nachrichten und Läufe lesen und selbst rechnen. Status- und Zuständigen-Wechsel kennt Paperclip als Punkt-Ereignisse (`extractIssueTimelineEvents`), aber ohne Dauer.

## Abweichungen vom Plan

- Die Zeitleiste lädt Aktivität und Läufe selbst, mit denselben Abfrageschlüsseln, die die Seite für „ganzer Verlauf“ nutzt. Grund: Die Seite lädt sonst nur das jüngste Fenster, und daraus lässt sich keine vollständige Zeitleiste bauen. Das sind zwei Anfragen mehr pro Aufgabenseite. Ist der ganze Verlauf schon offen, kosten sie nichts. Live-Ereignisse frischen beide Schlüssel schon heute auf.
- Ein Klick auf einen Abschnitt springt nicht zur Stelle im Chat. Stattdessen zeigt jeder Abschnitt beim Überfahren Halter, Art, Dauer und Uhrzeiten, und aufgeklappt gibt es eine Liste mit Uhrzeit, Halter, Art und Dauer. Der Sprung in den Chat bräuchte Anker in der Chat-Liste, die es für Statuswechsel im neuen Chat nicht gibt.
- Arten der Abschnitte: arbeitet (ein Lauf ist aktiv, Agentenfarbe), noch nicht begonnen (Agent hat sie, aber kein Lauf, Agentenfarbe blass) und wartet (grau, mit Grund: „In review“, „Blocked“, „No one assigned“, „With a person“, „Backlog“). Den letzten, noch offenen Wartegrund nennt die Zeitleiste mit dem Satz aus M3 („Blocked: Zugang zum Buchhaltungskonto freigeben“).
- Gefunden bei der Messung: Auf der Teilaufgabe LAB-177 zählte erst auch Lenas Leitungslauf als Arbeit (0,15 s), weil er die Teilaufgabe angelegt hat. Läufe, die für eine andere Aufgabe gestartet wurden (`contextIssueId`), zählen jetzt nicht mehr. Dafür gibt es einen eigenen Test (rot, dann grün).
- Testgetrieben: Logik (6 Tests) und Anzeige (3 Tests) waren erst rot, dann grün.

## Szenarien und Zahlen

| | Vorher | Nachher |
|---|---|---|
| Aufgaben mit Zeitleiste | 0 von 9 | 9 von 9, in 5 Läufen (hell und dunkel, Desktop und schmal, aufgeklappt) |
| Prüfungen gegen die Wahrheit aus der Datenbank | nicht möglich, die Seite nennt keine Dauern | erster Lauf 53 von 54, nach der Korrektur 54 von 54 in allen 4 weiteren Läufen; LAB-187 6 von 6 |
| Wartezeiten mit Grund | 0 | alle (9 von 9 Aufgaben, Prüfung `waitsNamed`) |
| Klicks bis „wer hatte sie am längsten, wo hat sie gewartet“ | Chat lesen und rechnen | 0. Die Zeile nennt es direkt, z. B. „Paul 3s · Mia 2s · waited 1s“ oder „Sara 1s · waited 9m 36s · longest: Blocked: Zugang zum Buchhaltungskonto freigeben 9m 35s“ |
| Echte Wartezeit auf eine Freigabe (LAB-187) | nicht sichtbar | „Mia 3s · waited 51s · longest: In review 51s“, Wahrheit: 51,07 s Prüfung, 3,40 s Arbeit |
| Anfragen pro Aufgabenseite | 158 bis 206 (9 Aufgaben) | 161 bis 166, rechnerisch 2 mehr. Die Streuung der Seite ist größer als dieser Unterschied. |
| Rechenzeit bei 200 Ereignissen und 100 Läufen | | 17 ms samt Testaufbau (Unit-Test, Grenze 50 ms) |
| Konsolenfehler | der bekannte 404 aus K2 | derselbe, kein neuer |
| Läufe, Tokens, Kosten | keine Änderung, die Zeitleiste liest nur | |

Die Abläufe im Labor sind kurz (5 bis 10 s bis „erledigt“). Deshalb sind die Balken bei `pruefung` und `leitung` fein. Die blockierten Aufgaben und LAB-187 zeigen, wie es mit langen Wartezeiten aussieht.

## Bilder

- Vorher: `screenshots/m2-vorher-aufgabe-light-desktop.png`
- Nachher: `screenshots/m2-nachher-uebergabe-dark-desktop.png`, `screenshots/m2-nachher-uebergabe-dark-narrow.png`, `screenshots/m2-nachher-blockiert-light-desktop.png`, `screenshots/m2-nachher-freigabe-light-desktop.png`, `screenshots/m2-nachher-leitung-light-narrow.png`

## Tests

- UI: `handoff-timeline` 6/6, `HandoffTimeline` 3/3, `tsc` sauber. Ganze UI-Suite: 639 Dateien, 7612 bestanden, 1 übersprungen. Am Server hat sich nichts geändert.

## Bewertung

„Wo hing es?“ beantwortet jetzt eine Zeile über dem Chat. Der Balken zeigt in Agentenfarben, wer gearbeitet hat, grau, wo gewartet wurde, und Punkte für jeden Lauf (rot bei Fehlschlag). Daneben steht die Bilanz in Worten. Aufgeklappt gibt es die Liste mit Uhrzeiten. Schmal kürzt sich die Zeile, die Liste ist in der Höhe begrenzt und scrollt.

## Offene Schwächen

- „In review“ deckt Freigaben und menschliche Prüfung ab, weil Paperclip beides als Status `in_review` führt. Den Unterschied kennt nur der offene Wartegrund aus M3.
- Der Sprung vom Abschnitt in den Chat fehlt (siehe oben).
- Personen heißen „Person“, nicht mit Namen. Dafür bräuchte die Zeitleiste das Mitgliederverzeichnis, eine Anfrage mehr.
- Bei sehr langen Aufgaben mit vielen kurzen Abschnitten werden einzelne Abschnitte im Balken sehr schmal (mindestens 2 px). In der Liste stehen sie vollständig.
