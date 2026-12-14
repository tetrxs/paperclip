# V2 Vermittler, wenn beide Seiten abgeschottet sind

## Was

Ein Vermittler ist ein Ort, den beide Seiten von innen nach außen erreichen (nur ausgehendes HTTPS). Jede abgeschottete Seite hält bei ihm eine Abholanfrage offen und bekommt darüber die Anfragen der Gegenseite; die Antwort geht denselben Weg zurück. Das bestehende Protokoll (Koppeln, Senden, Abholen) bleibt, der Vermittler reicht nur durch.

## Beleg

Befund: Koppeln mit zwei abgeschotteten Seiten wird abgelehnt (`peer_unreachable`).

## Referenzen

- `server/src/modules/federation/application/use-cases.ts`: `redeemInvite`, `deliver`, `pullOnce`, `handlePull`.
- `server/src/modules/federation/domain/federation.ts`: `isAllowedPeerUrl`, `FEDERATION_PULL_HOLD_MS`.
- Routen `server/src/routes/federation*.ts`, Abholschleife (`federation-puller`).

## Wie entwickeln

1. Vermittler als reines Weiterreichen nur für `/api/federation/v1/*`: `POST <relay>/relay/v1/to/<postfach>/<pfad>` wartet, bis der Empfänger die Anfrage abholt und beantwortet; `POST <relay>/relay/v1/poll/<postfach>` mit Postfach-Schlüssel holt die nächste Anfrage; `POST <relay>/relay/v1/reply/<anfrage>` liefert die Antwort.
2. Postfach: zufällige ID, die erste Abholung legt den Schlüssel fest (gespeichert als Hash). Wer nur die ID kennt, kann senden, aber nichts abholen. Alles Weitere schützt die Signatur je Kopplung.
3. Eingebaut im Server (eingeschaltet per Einstellung) und als eigenständiges Skript ohne Datenbank, damit jeder einen Vermittler auf irgendeinem erreichbaren Rechner starten kann.
4. Eine Seite "erreichbar über Vermittler" gibt als Adresse `<relay>/relay/v1/to/<postfach>` an; der Rest des Codes bleibt unverändert, eine Schleife bedient das Postfach.

## Wie prüfen

- Unit-Tests des Vermittlers (Postfach, Schlüssel, Zeitüberschreitung, nur Verbundpfade).
- Integrationstest: zwei Paperclips, beide nur über den Vermittler, Koppeln, Frage und Antwort mit Datei.
- Labor: Netzlage "beide zu" vorher (abgelehnt) und nachher.
