# V4 Abnahme im Labor über alle Netzlagen

## Was

Matrix aus Netzlagen (beide erreichbar, nur A erreichbar, nur B erreichbar, beide zu über Vermittler) und Szenarien (`frage`, `chat`, `pingpong`, `pause`, Neustart einer Seite, Ausfall des Vermittlers). Je Zelle zweimal: angekommen, Antwort zurück, Zeiten, Hinweise.

## Wie prüfen

- Ergebnis in `webscale/docs/messungen/2026-12-14-verbund-*.md`.
- Ziel: jede Zelle kommt an; Zeiten im Bereich von heute direkt (Antwort unter 10 s mit Fake-Agenten); ein Ausfall zeigt einen klaren Hinweis statt Stille.

## Nachtrag (14.12.2026, nach der Umsetzung)

Abweichungen und Entscheidungen beim Bau, nach Bauchgefühl entschieden:

- Szenarien: `g3run.mjs` kennt neu `ausfall` (eine Seite oder der Vermittler fällt aus, Lena fragt währenddessen, danach kommt alles zurück). `netzlagen.sh` nimmt die Szenarien aus `G3_SCENARIOS` und baut daraus `neustart-b` (Labor B gestoppt und wieder gestartet) und `relais-weg` (Vermittler beendet und wieder gestartet). Ein Ausfall dauert 150 s, damit die Warnschwelle von 2 min ohne Kontakt erreicht wird.
- Pause bleibt ein Halt: Was während einer Pause an den Partner geht, wird nicht zugestellt; das ist so gebaut und bleibt so. Falsch war nur der Text: Die Oberfläche versprach "Messages wait". Jetzt sagt sie "Paused by you: nothing goes back and forth until you resume." und, wenn der Partner pausiert, "Paused by them: messages to them are not delivered until they resume." (vorher stand dort "Connected directly."). Der Hinweis im Chat sagt "Not delivered to <Partner>."
- Neustart einer Seite: Wer neu startet, grüßt alle Partner, die er direkt erreicht (`announce` beim Start, leerer signierter Austausch). Wer den Gruß bekommt und für diese Kopplung einen Fehler stehen hat, schickt das Wartende sofort statt erst nach der wachsenden Wartezeit zwischen zwei Versuchen (vorher bis zu 160 s nach dem Neustart).
- Vermittler weg: Antwortet das eigene Postfach beim Vermittler nicht, steht das an der Kopplung ("the relay at <host> does not answer (…)"); antwortet es wieder, verschwindet der Satz, und Paperclip grüßt den Partner, damit dessen Wartendes sofort kommt (vorher kam die Antwort in der Netzlage "A zu" gar nicht mehr an, solange A nichts Neues schickte).
- Partner holt nicht mehr ab: Bei einer Kopplung, deren Partner seine Nachrichten abholt, gab es keinen Fehler zu sehen, wenn er wegblieb; die Oberfläche sagte "Connected". Jetzt nach 2 min ohne Abholen "No contact for N min: they have not fetched their messages. Messages wait here until they do."
- Messung: Die erste Matrix lief versehentlich teils schon mit den neuen Änderungen, weil die Labore aus dem Arbeitsverzeichnis starten. Für den Vergleich lief deshalb ein sauberer Vorher-Lauf der Ausfälle auf dem Stand V3 (f0466d8b8). Die übrigen Szenarien (Frage, Chat, Pingpong, Pause) hat V4 im Server nicht verändert.
- Die Oberfläche wurde nicht im Browser angesehen; geprüft ist sie mit Komponententests.

Messung: `webscale/docs/messungen/2026-12-14-verbund-v4.md`.

## Nachtrag 2 (15.12.2026)

Der offene Punkt aus der Messung ist erledigt: Das Postfach fragt beim Start und nach Fehlern ohne Halten ab (`?wait=0`), und Abholen wie Postfach warten nach Fehlern 2 bis 5 s statt bis 15 s. "A zu, Vermittler weg" braucht nach dem Wiederanlauf 0,9 s statt 40 s, "beide zu, Vermittler weg" 3 bis 8 s statt 16 bis 31 s. Messung: `webscale/docs/messungen/2026-12-15-verbund-postfach.md`.
