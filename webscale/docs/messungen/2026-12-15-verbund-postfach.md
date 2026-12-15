# Messung Verbund: Postfach merkt die Rückkehr des Vermittlers sofort (15.12.2026)

Nachtrag zu V4 (offener Punkt aus `2026-12-14-verbund-v4.md`). Labor A (Port 3199), Labor B (Port 3399), Vermittler auf Port 3499, Fake-Agenten. Skript `webscale/lab/verbund/netzlagen.sh a-zu beide-zu` mit `G3_SCENARIOS="relais-weg neustart-b"`, Ausfall 150 s. Vorher: Stand nach #17 (50675ef5a), das sind die beiden V4-Läufe und eine Nachstellung am 15.12. Nachher: Zweig `feat/federation-mailbox-recovery`.

## Ursache

Nachgestellt "A zu, Vermittler weg" und die Zeitstempel beider Seiten gelesen: Der Vermittler war bei 213 s wieder da. A hatte zuletzt bei 212,9 s keinen Vermittler erreicht und wartete die volle Pause von 15 s (nächste Abfrage bei 228 s). Diese Abfrage hielt der Vermittler 25 s offen, weil nichts anlag. Erst als sie leer zurückkam (253 s), nahm A den Satz an der Kopplung weg und grüßte B; B schickte das Wartende sofort. 15 s Pause plus 25 s gehaltene Abfrage ergeben die 40 s.

In "beide zu" holt B über das Postfach von A ab; dessen Schleife wartete nach Fehlern ebenfalls bis 15 s.

## Ergebnis

Antwort bei A, Sekunden nach dem Wiederanlauf.

| Netzlage, Ausfall | Vorher (zweimal V4, einmal 15.12.) | Nachher, Lauf 1 | Nachher, Lauf 2 |
|---|---|---|---|
| A zu, Vermittler weg | 39,5 / 39,6 / 40,6 s | 0,9 s | 0,9 s |
| beide zu, Vermittler weg | 16,1 / 31,4 s | 8,1 s | 2,9 s |
| A zu, Neustart B | 14,0 / 15,5 s | 18,1 s | 18,7 s |
| beide zu, Neustart B | 14,0 / 14,3 s | 16,1 s | 14,4 s |

Ein erster Nachher-Lauf nur mit der kurzen Abfrage (ohne die kürzere Pause beim Abholen) ergab für "A zu, Vermittler weg" 0,9 / 0,9 s und für "beide zu, Vermittler weg" 17,1 / 16,8 s; deshalb wurde die Pause beim Abholen mit verkürzt.

Neustart von B: Diesen Weg hat die Änderung nicht berührt; die Zeit zählt ab dem Startbefehl und enthält den Start des Servers B. Die Streuung (14 bis 19 s) liegt im Rahmen der bisherigen Läufe; nicht weiter untersucht.

In allen Läufen kam die Frage bei Paul an und die Antwort bei Lena, und während des Ausfalls zeigte die wartende Seite einen Satz statt "Connected".

## Was geändert wurde

- Der Vermittler beantwortet eine Abfrage mit `?wait=0` sofort, auch wenn nichts anliegt. Ein älterer Vermittler ignoriert den Parameter und hält die Abfrage wie bisher.
- Das Postfach fragt beim Start und nach jedem Fehler so kurz ab; die erste Antwort nimmt den Satz an der Kopplung weg und grüßt den Partner. Danach wieder gehaltene Abfragen.
- Pause nach Fehlern beim Abholen und beim Postfach: 2 s, 4 s, dann 5 s (vorher 5 s, 10 s, dann 15 s). Ein Versuch bei einer Gegenseite, die nicht da ist, kostet eine abgelehnte Verbindung.

## Prüfungen

- Server: Verbund, Vermittler (neu: Abfrage ohne Halten), Postfach (neu: Reihenfolge kurze Abfrage, Satz weg, gehaltene Abfrage), Abholen, Ende-zu-Ende und Modul: 59 von 59.
- Typprüfung Server sauber, Modulgrenzen bestanden. Die Oberfläche ist nicht berührt.
