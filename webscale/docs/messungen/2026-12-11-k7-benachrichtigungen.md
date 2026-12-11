# Messung K7 Benachrichtigungen (2026-12-11)

Branch: `feat/board-notify`. Labor wie bei K8, dazu:
- `webscale/lab/fake-discord.mjs`: ein nachgebautes Discord auf Port 3299. Es nimmt dieselben REST-Aufrufe an wie Discord (`POST /users/@me/channels`, `POST /channels/:id/messages`) und schreibt jede DM als Zeile nach `~/.paperclip-lab/discord-dms.jsonl`. Mit `--status 403` lehnt es alles ab.
- `webscale/lab/discord-link.mjs`: legt der Laborfirma einen Discord-Bot an (Token als Firmengeheimnis, Verbindung, Endpunkt) und verknüpft das Board-Konto mit einem Discord-Konto, so wie es Paperclip nach einer Nachricht an den Bot tut.
- `lab.sh` setzt `PAPERCLIP_DISCORD_API_URL` auf das Fake. Kein Aufruf geht an das echte Discord.
- Szenario `meldungen` in `measure.mjs`, mit 4 Aufgaben je Lauf:
  - `einfach`: Mia erledigt etwas.
  - `freigabe`: Mia bittet um Freigabe, die automatisch erteilt wird.
  - `blockiert`: Sara kommt nicht weiter.
  - `absturz`: Emils Lauf bricht mit Fehler ab, Paperclip wiederholt ihn.

Vorher: Server aus `0b2991e4a` (Stand nach K8), Bot verknüpft, gleiches Szenario.

## Was es vorher schon gab

- Eine Discord-Anbindung (`chat-discord`): Bot pro Firma, Kontoverknüpfung (`chat_identity_links`), Antworten im Kanal. Der Bot antwortet nur, er schreibt nie von sich aus (`proactiveDirectMessages: false`). Nachrichten bei Ereignissen gab es nicht, auch keine Einstellungen dafür.
- Die Inbox in Paperclip, die man aber öffnen muss.

## Abweichungen vom Plan

- Modul heißt `server/src/modules/board-notify/` (Muster `mention-wake`: domain, application, adapters). Es abonniert `subscribeCoreDomainEvents` und nutzt Paperclips vorhandenen Bot: Token aus den Firmengeheimnissen, Empfänger aus der Kontoverknüpfung. Es baut keine eigene Verbindung auf. Die DM geht über Discords REST-Schnittstelle.
- Neue Tabelle `user_notification_preferences` (Migration `0514`, rein additiv, rückbaubar mit `DROP TABLE`). Ohne Zeile ist alles an.
- Empfänger ist die verantwortliche Person des Ereignisses, sonst die Standardperson der Firma. Was die Person selbst getan hat, meldet K7 nicht.
- Der Schalter liegt unter Einstellungen, Profil, „Notifications“, und gilt pro Person und Firma.
- Echte DMs an Vincent gibt es erst nach seinem Go. Im Labor läuft nur das Fake.

## Szenarien und Zahlen

| | Vorher | Nachher (2 Läufe, LAB-115 bis LAB-122) |
|---|---|---|
| DMs bei Freigabe nötig | 0 | 2 von 2 |
| DMs bei Aufgabe fertig | 0 | 4 von 4 (auch nach erteilter Freigabe) |
| DMs bei Aufgabe blockiert | 0 | 2 von 2 nach Eskalation, 1 von 1 direkt (LAB-123, siehe unten) |
| DMs bei Absturz | 0 | 1 pro Aufgabe, bei je 3 Fehlläufen |
| Doppelte DMs | 0 | 0 |
| Zeit Ereignis bis DM | nicht vorhanden | 19 bis 134 ms (Median 32 ms, 12 DMs) |
| Schalter „Task done“ aus, 2 fertige Aufgaben | nicht vorhanden | 0 DMs (mit Schalter an: 2) |
| Discord antwortet 403 | nicht vorhanden | 0 DMs, je eine Warnung „board notification not delivered“ im Log, Aufgaben trotzdem 2/2 fertig, Token nicht im Log |
| Läufe, Tokens, Kosten pro Lauf mit 4 Aufgaben | 8 Läufe, 0,0858 $ | 8 Läufe, 0,0894 $ |

Der Unterschied bei den Kosten kommt vom Szenario. Das Fake-Claude meldet feste Tokens, K7 selbst ruft kein Modell auf. Die DM kostet nichts.

## Was der erste Nachher-Lauf gezeigt hat (und was dann geändert wurde)

Erster Lauf (LAB-111 bis LAB-114):
1. Pro Fehllauf kam eine eigene DM. Paperclip wiederholt einen abgebrochenen Lauf, also kamen für eine Aufgabe 3 Meldungen innerhalb einer Minute. Die alte Aufgabe LAB-110 aus dem Vorher-Lauf meldete sich weiter. Jetzt wird pro Aufgabe gebündelt: eine DM, dann 10 Minuten Ruhe.
2. „Blockiert“ kam nie an. Zwei Gründe:
   - Das Laborszenario blockierte gar nicht. Paperclip verlangt dafür einen Grund (`unblockDescriptor`), und ein Agent darf nur sich selbst als Verantwortlichen nennen. `fake-claude.mjs` kann das jetzt (`"unblock": "..."`).
   - Paperclip setzte die Aufgabe nach zwei erfolglosen Reparaturversuchen selbst auf blockiert und übergab sie dem Board (`issue.disposition_repair_escalated`). Diese Aktion löste kein Domain-Ereignis aus. Weder Plugins noch Kernfunktionen sahen den Statuswechsel. Behoben als eigener kleiner Commit (Kandidat für Paperclip). K7 meldet das jetzt mit „Paperclip stopped retrying and handed it to you.“, beim direkten Blockieren mit dem Grund des Agenten.

Beispiel-DMs aus dem Fake:
```
Approval needed: Post veröffentlichen?
LAB-120 Instagram-Post veröffentlichen #2 (7qywg)

Blocked: LAB-123 Rechnung an Kunden schicken #1 (7wup0) (Sara)
Zugang zum Buchhaltungskonto freigeben

Run failed: LAB-122 Export der Kundendaten #4 (7qywg) (Emil)
Claude exited with code 1: Export failed: connection to the database was refused
```
Jede DM endet mit einem Link auf die Aufgabe oder Freigabe, sofern die Instanz eine öffentliche Adresse kennt (`authPublicBaseUrl`). Im Labor gibt es keine, deshalb steht dort kein Link.

## Oberfläche

Einstellungen, Profil, Abschnitt „Notifications“: vier Schalter und die Zeile „Discord DM to @board“. Ohne verknüpftes Konto steht dort, wie man es verknüpft. Keine Konsolenfehler, hell und dunkel, Desktop und schmal.

![hell](../screenshots/k7-nachher-einstellungen-light-desktop.png)
![dunkel](../screenshots/k7-nachher-einstellungen-dark-desktop.png)
![schmal](../screenshots/k7-nachher-einstellungen-light-narrow.png)
![dunkel schmal](../screenshots/k7-nachher-einstellungen-dark-narrow.png)
![nicht verknüpft](../screenshots/k7-nachher-nicht-verknuepft-light-desktop.png)

## Tests

- Modul `board-notify`: Klassifizierung, Nachricht, Ablauf (Entprellung, Schalter, kein Ziel, Fehler), Discord-Adapter, dazu ein Integrationstest mit eingebetteter Datenbank (Ziel und Token auflösen, pausierter Bot, Freigabe Ende zu Ende, Route mit 400 und 403). 21 grün.
- `activity-event-type-mapping.test.ts`: die Eskalation wird als `issue.updated` veröffentlicht.
- UI: `NotificationPreferencesControl.test.tsx`.

## Bewertung

Besser: Vorher erfuhr man nur in Paperclip, dass etwas wartet. Jetzt kommt jede der vier Meldungen innerhalb von Millisekunden als DM, ohne Dubletten. Bei Abstürzen kommt eine DM statt einer pro Wiederholung, und man kann jede Art abschalten. Ein fehlender oder gesperrter Bot stört die Arbeit nicht.

## Offene Schwächen

- Scheitert eine DM, versucht K7 es nicht noch einmal. Die Meldung steht nur im Log.
- Die Entprellung liegt im Speicher. Nach einem Neustart kann eine Meldung einmal doppelt kommen.
- Nur Discord. Weitere Kanäle (E-Mail, Slack) passen in den Port `send`, sind aber nicht gebaut.
- Eine Aufgabe, die dauerhaft abstürzt, meldet sich alle 10 Minuten neu (LAB-110: 16:27 und 16:43).
- Echter Discord-Versand ist ungetestet. Er braucht Vincents Bot-Token und sein Go.
