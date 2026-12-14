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

## Nachtrag

1. Ein Postfach je Kopplung statt eines je Paperclip. Die Postfach-ID steckt in der eigenen Adresse der Kopplung (`selfUrl` = `<vermittler>/relay/v1/to/<postfach>`), der Schlüssel wird aus dem privaten Schlüssel der Kopplung abgeleitet (`relayMailboxKey`). So braucht es keine neue Tabelle und keine Schemaänderung, und der Schlüssel übersteht Neustarts beider Seiten und des Vermittlers.
2. Nur die einladende Seite braucht den Vermittler. Die beitretende Seite tritt ohne Adresse bei und holt ab, wie bisher hinter einer Firewall; ihre Abholung geht an die Adresse der Gegenseite, also durch den Vermittler. Ein Vermittler auch für die beitretende Seite ist nicht gebaut, weil er nichts schneller macht.
3. Der Vermittler antwortet sofort `mailbox_offline`, wenn niemand abholt oder eine Anfrage nicht innerhalb von 10 s abgeholt wird; sonst wartet der Absender bis 55 s auf die Antwort (eine Abholung wird bis 25 s gehalten).
4. Eingebaut per `PAPERCLIP_FEDERATION_RELAY=true` (vor allen Body-Parsern), eigenständig mit `npx tsx server/scripts/federation-relay.ts --port <port>`; `GET /relay/v1/health` sagt, dass es ein Vermittler ist. HTTPS davor stellt, wer den Vermittler betreibt (Reverse Proxy oder Tunnel).
5. Der Vermittler kann lesen, was er durchreicht (wie jeder Proxy), aber nichts fälschen: Nachrichten sind je Kopplung signiert, das Koppeln beweist das einmalige Einladungsgeheimnis. Wer ihm nicht traut, betreibt einen eigenen.
6. Oberfläche: im Einladungsdialog dasselbe Häkchen wie beim Beitreten ("This Paperclip can't be reached from outside"), dann ein Feld für den Vermittler statt der Adresse. Im Browser nicht angesehen (das Labor liefert eine gebaute Oberfläche); die einfache Einrichtung folgt in V3.
