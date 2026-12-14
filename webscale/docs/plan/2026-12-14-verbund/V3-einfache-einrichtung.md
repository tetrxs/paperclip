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
