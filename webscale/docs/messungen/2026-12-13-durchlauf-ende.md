# Durchlauf: Endmessung nach allen Schritten

Stand: `webscale/2026.1207` mit allen Schritten gemergt (b850f6077, Merge von tetrxs/paperclip#12), Labor `lab` frisch neu gestartet, Server mit `NODE_ENV=production`. Fake-Discord und Fake-App liefen. Vor jedem Lauf wurden offene Störungen geschlossen. Niemand hat Agenten oder Aufgaben von Hand zurückgesetzt.

Aufruf (zweimal): `labrun webscale/lab/durchlauf.mjs --label 12-ende-1` und `-2`. Ergebnisse: `$LAB_HOME/results/durchlauf-12-ende-*.json`.

## Ergebnis

| Größe | Ausgang vorher-1 | Ausgang vorher-2 | Ende-1 | Ende-2 |
|---|---|---|---|---|
| Fälle im Szenario | 7 | 7 | 13 | 13 |
| Totzeit (Minuten) | 13,6 | 13,6 | 0,2 | 0,1 |
| Eingriffe von außen | 9 | 9 | 0 | 0 |
| Fälle erledigt | 7 von 7, sechs erst nach Eingriff | 7 von 7, ebenso | 13 von 13 ohne Eingriff | 13 von 13 ohne Eingriff |
| verlorene Erwähnungen | 4 von 6 | 4 von 6 | 0 von 2 | 0 von 2 |
| Selbstblockaden | 3 | 3 | 0 | 0 |
| Abbrüche durch Neuzuweisung | 0 | 0 | 0 | 0 |
| Läufe mit Zeitüberschreitung | nicht gemessen | nicht gemessen | 0 | 0 |

Im Ausgang zählten die Erwähnungen der Eingriffe mit (6 statt 2), weil der Eingriff im Fall `erwaehnung` Emil erneut erwähnt. Das Szenario wuchs mit den Schritten um `stillstand`, `pause`, `schein`, `uebergabe`, `langjob`, `textwarten` und die echte Verbindung im Fall `verbindung`. Mehr Fälle bei weniger Totzeit heißt: die Verbesserung kommt nicht aus einem leichteren Szenario.

Totzeit je Fall in Sekunden (Ende-1 / Ende-2): kette 1 / 0, erwaehnung 1 / 1, karte 0 / 0, mensch 1 / 1, verbindung 0 / 0, backlog 1 / 1, textwarten 1 / 1, selbstblock 0 / 0, stillstand 2 / 2, pause 2 / 1, schein 0 / 0, uebergabe 1 / 1, langjob 2 / 1.

## Ziel erreicht?

Ziel der Endmessung war Totzeit 0 und Eingriffe 0. Eingriffe sind 0. Die Totzeit ist nicht genau 0, aber höchstens 2 Sekunden je Fall. Das ist die Spanne zwischen dem Ende eines Laufs und dem Einreihen des nächsten Weckrufs, abgetastet einmal je Sekunde; keine Aufgabe lag ohne nächsten Handelnden, bis jemand von außen kam.

## Verlauf über die Schritte

Summen der Gesamtmessung nach jedem Schritt (Mittel der zwei Läufe, gerundet):

| nach | Fälle | Totzeit (Minuten) | Eingriffe | Was die Zahl bewegt hat |
|---|---|---|---|---|
| Ausgang | 7 | 13,6 | 9 | |
| 01 Erwähnung | 7 | 7,5 | 5 | Erwähnungen gehen nicht mehr verloren |
| 02 blocked | 7 | 4,5 | 3 | keine Selbstblockade mehr |
| 03 Fragekarte | 7 | 3,0 | 2 | Karten erreichen einen Adressaten |
| 04 Laufende | 8 | 3,1 | 2 | neuer Fall `stillstand` ohne Eingriff |
| 05 Ketten | 9 | 3,1 | 2 | neuer Fall `pause` ohne Eingriff |
| 06 Mensch | 10 | 1,6 | 1 | eine DM an den Menschen statt Warten; neuer Fall `schein` |
| 11 Regeln | 10 | 1,6 | 1 | Skill-Regeln, `NODE_ENV` nicht mehr vererbt |
| 07 Prüfung | 11 | 1,6 | 1 | Owner einer Blockade kommt zum Zug; neuer Fall `uebergabe` |
| 08 Lange Jobs | 12 | 1,6 | 1 | `langjob` ohne Zeitüberschreitung |
| 09 Störung | 12 | 1,6 | 1 | eine Meldung je kaputter App, Paul hängt nicht mehr |
| 10 Backlog | 13 | 0,1 | 0 | Backlog rückt nach, Warten im Text wird Verbindung |
| Ende | 13 | 0,1 | 0 | gleicher Stand, frisch gestartet |

Einzelheiten je Schritt: `2026-12-13-durchlauf-01.md` bis `-10.md` und `-11.md`.

## Was das Labor nicht zeigt

- Die Agenten im Labor sind Fakes mit festen Schritten. Sie halten sich an den Skill. Echte Agenten tun das nicht immer; die Regeln im Server (422 bei Selbstblockade, Karte ohne Adressat bekommt einen, Warten im Text wird abgelehnt, Reparatur am Laufende) fangen das ab, aber wie oft ein echter Agent dagegen läuft, zeigt erst der Betrieb.
- DMs gehen an Fake-Discord. Ob eine echte DM ankommt und der Mensch antwortet, misst das Labor nicht.
- Auf dem echten Server ist nichts eingespielt. Das passiert erst nach Vincents Go über `webscale/ops/`.
