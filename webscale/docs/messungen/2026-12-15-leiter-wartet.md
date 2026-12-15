# Leiter wartet auf Teilaufgaben (2026-12-15)

Schritt 10, Punkt 3 (Weckruf an den Leiter) war bewusst nicht gebaut und sollte im Labor beobachtet werden. Neuer Fall `leiterwartet` im Szenario `durchlauf`:

- Emil bekommt "Quartalsbericht", legt zwei Teilaufgaben an: "Zahlen sammeln" (Mia, etwa 2 s) und "Bericht schreiben" (Sara, etwa 20 s).
- Er schreibt "Ich warte auf die Teilaufgaben." und beendet seinen Lauf. Er hält nichts fest: keine Blockade, keinen Besitzer.
- Sind beide Teilaufgaben fertig, schließt er die Eltern-Aufgabe.

Aufruf: `labrun webscale/lab/durchlauf.mjs leiterwartet --label <name>`. Labor A, Netzlage offen.

## Ergebnis

| | vorher | nachher |
|---|---|---|
| fertig nach | 29 s | 28 s |
| Eingriffe von außen | 0 | 0 |
| Läufe des Leiters | 4 (Zuweisung, 2 Reparaturen, Abschluss) | 2 (Zuweisung, Abschluss) |
| Lauf des Vorgesetzten (Lena) | 1 | 0 |
| Systemnotiz "Paperclip exhausted the bounded original-owner disposition repair" | ja | nein |
| DM an den Menschen "Action needed" | ja, nach 10 s | nein |

Vorher fand Schritt 04 keinen nächsten Handelnden, weil Paperclip offene Teilaufgaben nicht als Warten zählte. Es weckte Emil zweimal, dann Lena und gab die Aufgabe dann an den Menschen, obwohl Mia und Sara arbeiteten. Der Weckruf an den Leiter, den Punkt 3 wollte, kam schon vorher: Paperclip weckt die Eltern-Aufgabe, sobald die letzte Teilaufgabe fertig ist (`issue_children_completed`).

Nachher gilt eine offene Teilaufgabe als nächster Handelnder (`resolveNextActor`, Weg `children`; Reparaturgrund `children`). Teilaufgaben im Backlog zählen nicht, sie sind geparkt.

## Rest

Beim Abschluss der letzten Teilaufgabe legt Paperclip 3 ms vor dem Weckruf `issue_children_completed` einen Reparaturversuch an (keine offene Teilaufgabe mehr, der Weckruf noch nicht da). Beide fallen in einen Lauf zusammen, der Lauf trägt deshalb den Grund `issue_disposition_repair`. Es gibt nur diesen einen Lauf, keine Notiz und keine DM. Nicht behoben, weil es nichts Sichtbares auslöst.

Die tote Zeit des Skripts (17 s vorher, 22 s nachher) zählt die Wartezeit der Eltern-Aufgabe mit, weil das Skript offene Teilaufgaben nicht als Handelnden kennt. Sie misst hier nichts Neues.

## Prüfung

- Tests: `next-actor.test.ts` (offene Teilaufgaben sind ein nächster Handelnder), `legacy-continuation-authority.test.ts` (ein Leiter mit laufender Teilaufgabe bekommt keine Reparatur; eine Teilaufgabe im Backlog zählt nicht). Vorher rot, nachher grün.
- Typprüfung Server sauber.
