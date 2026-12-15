# Verbund: Oberfläche im Browser (2026-12-15)

Die Verbund-Oberfläche war bis V4 nur über Tests und Laborskripte geprüft, nie im Browser. Hier mit Playwright angesehen, Labor A (Agentur Berg) mit Labor B (Labor) gekoppelt, Netzlage offen, Breite Desktop, hell und dunkel.

## Angesehen

| Ansicht | Zustand | Befund |
|---|---|---|
| Projekt, Reiter Partners | normal | in Ordnung |
| Agenten-Chat mit Paul (Partner) | normal | in Ordnung; das Banner "Waiting for review" im Chat nicht weiter untersucht |
| Reiter Partners | B pausiert die Kopplung | in Ordnung ("Paused by them") |
| Agenten-Chat | B pausiert, A schreibt | **Fehler 1** |
| Reiter Partners und Chat | Labor B gestoppt | **Fehler 2** |
| beides | Labor B wieder gestartet | Nachricht "Paul, bist du da?" kam nach wenigen Sekunden an, Fehlertext verschwand |

Nicht angesehen: schmale Breite (Telefon).

## Fehler 1: Hinweise von Paperclip standen als Worte des Partner-Agenten da

Während einer Pause schreibt Paperclip in die Aufgabe, dass die Nachricht nicht zugestellt wurde. Der Kommentar trug als Autor den Stellvertreter des Partner-Agenten. Im Chat sah es aus, als hätte Paul selbst geschrieben "Not delivered...".

Jetzt: Alle Hinweise des Verbunds (nicht zugestellt, Kopplung pausiert, Gespräch angehalten) sind Systemhinweise (`authorType: system`, Darstellung `system_notice`, Ton Warnung) mit eigener Überschrift, etwa "Not delivered to Agentur Berg". Sie wecken niemanden, weil Paperclip Systemkommentare nicht weiterreicht.

## Fehler 2: Abzeichen und Satz widersprachen sich

Mit gestopptem Labor B zeigte die Karte im Reiter Partners in den ersten zwei Minuten ein grünes Abzeichen "Connected" neben einem roten Fehlertext. Der Chat sagte "Sent to Agentur Berg", obwohl nichts angekommen war.

Jetzt:

- Ein frischer Fehler heißt "Trying again" (Abzeichen gelb), der Satz sagt, dass Nachrichten warten und rausgehen, sobald Kontakt besteht. Nach zwei Minuten wird daraus "No contact" (rot).
- Das Abzeichen folgt immer dem Satz (`federationLinkBadge`).
- Im Chat steht bei einer wartenden Nachricht "Not with {Partner} yet." und der Grund.

## Pingpong: "Paperclip exhausted the bounded original-owner disposition repair"

Im Szenario `pingpong` (V4) erscheint diese Systemnotiz. Ursache: Die Fake-Agenten kommentieren dort endlos und setzen nie einen Status. Paperclips Reparatur (Durchlauf 04) fordert sie auf, festzuhalten, wie es weitergeht. Die Fakes ignorieren das, nach den Versuchen geht die Aufgabe an den Menschen. Das ist das gewollte Verhalten bei einem Agenten, der nichts festhält, kein Fehler im Verbund. Ein echter Agent antwortet auf die Reparatur. Dieselbe Notiz kam auch beim Leiter, der auf Teilaufgaben wartet; das war ein echter Fehler und ist eigens behoben (`2026-12-15-leiter-wartet.md`).

## Prüfung

- Server: Verbund-Tests 59 von 59, Typprüfung sauber, Modulgrenzen in Ordnung.
- UI: Typprüfung sauber (bekannte Fehler nur unter `storybook/`), Tests 449 bestanden, 1 übersprungen.
- Browser: vorher und nachher je Zustand, Bilder nicht im Repository.
