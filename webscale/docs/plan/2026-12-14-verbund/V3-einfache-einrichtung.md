# V3 Einfache Einrichtung und sichtbarer Zustand

## Was

Ein Einladungscode reicht. Paperclip wählt den Weg selbst: direkt, Abholen oder Vermittler, je nachdem, wer wen erreicht. Die Kopplung zeigt in einem Satz, wie sie trägt und wann zuletzt Kontakt war; Chat und Aufgabe zeigen es, wenn eine Nachricht wartet.

## Beleg

Befund: "es ging, aber so richtig deutlich war es dann doch nicht". Heute muss man wissen, wer erreichbar ist, und den Haken "can't be reached" setzen.

## Wie entwickeln

1. Beim Einladen und Beitreten prüft Paperclip die eigene Erreichbarkeit über die Gegenseite oder den Vermittler und wählt den Weg; der Haken bleibt als Übersteuerung.
2. Zustandssatz je Kopplung ("Connected directly", "They fetch from us", "Via relay <host>", "No contact for 3 min: <Grund>").
3. Wartende Nachricht im Chat: "Waiting for <Partner> since …".

## Wie prüfen

- Tests der Wegwahl für alle vier Netzlagen.
- Labor: Einrichtung mit einem Code in allen Netzlagen ohne Haken.

## Nachtrag (14.12.2026, nach der Umsetzung)

Abweichungen und Entscheidungen beim Bau, nach Bauchgefühl entschieden:

- Ein Code, zwei Wege: Der Einladungscode trägt die Adresse der einladenden Seite und, wenn die Instanz einen Vermittler kennt, ihr Postfach dort als zweiten Weg (`r` im Code). Die beitretende Seite probiert die Wege der Reihe nach und nimmt den ersten, der antwortet; antwortet keiner, den Vermittler. Damit entfällt die Prüfung "über die Gegenseite": sie passiert beim Beitreten von selbst.
- Postfach aus dem Schlüssel: Die Postfachkennung wird aus dem privaten Schlüssel der Kopplung abgeleitet (`relayMailboxId`), wie schon der Postfachschlüssel in V2. Keine neue Spalte, keine Migration. Die einladende Seite hält ihr Postfach offen, solange die Einladung gilt, und behält es, wenn der Partner darüber kommt.
- Vermittler der Instanz: `PAPERCLIP_FEDERATION_RELAY_URL` nennt einen Vermittler, den jede Einladung als zweiten Weg mitgibt. Ohne ihn verhält sich alles wie bisher.
- Eigene Adresse: Ohne Eingabe gilt die bekannte öffentliche Adresse (`PAPERCLIP_PUBLIC_URL`). Kennt Paperclip keine Adresse und keinen Vermittler, lehnt es das Einladen mit einem Satz ab, der sagt, was fehlt (`no_address`).
- Der Haken "can't be reached", die Adresse und der Vermittler stehen weiter zur Verfügung, aber eingeklappt unter "Advanced". Ein Knopf zum Einladen, einer zum Beitreten.
- Zustandssatz je Kopplung statt der Zeile "Last contact failed": "Connected directly.", "Connected: they can't be reached from here and fetch their messages from this Paperclip.", "Connected: this Paperclip can't be reached and fetches its messages from them.", "Connected through the relay at <host>.", nach mehr als 2 min ohne Kontakt "No contact for N min: <Grund>. Messages wait and go out as soon as contact is back."
- Chat: Der Hinweis unter einer Nachricht an den Partner liest den Zustand der Kopplung (alle 15 s): "Not with <Partner> yet. …" bei gestörtem Kontakt, "Waiting to go to <Partner>. …" bei Pause, sonst "Sent to <Partner>. The answer appears here." Eine Uhrzeit "seit …" fehlt; der Satz nennt die Minuten ohne Kontakt.
- Labor: Eine tote öffentliche Adresse nahm den eigenen Agenten die Verbindung zum eigenen Server. Das Skript `netzlagen.sh` setzt deshalb `PAPERCLIP_API_URL` auf Loopback.
- Die Oberfläche wurde nicht im Browser angesehen; geprüft ist sie mit Komponententests.

Messung: `webscale/docs/messungen/2026-12-14-verbund-v3.md`.
