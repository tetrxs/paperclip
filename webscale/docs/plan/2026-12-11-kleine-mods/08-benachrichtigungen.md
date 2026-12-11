# K7 Benachrichtigungen

## Was
Eine Nachricht an Vincent bei: Freigabe nötig, Aufgabe blockiert, Lauf fehlgeschlagen, Aufgabe fertig. Pro Ereignis an- und abschaltbar. Kanal zuerst Discord-DM, später weitere.

## Referenzen
- Paperclips Discord-Anbindung: `server/src/services/chat-discord*.ts`, `chat-channels.ts`
- Kern-Ereignisse: `subscribeCoreDomainEvents` in `server/src/services/activity-log.ts` (Beispiel: `server/src/modules/mention-wake/`)

## Wie entwickeln
1. Prüfen, ob Paperclip solche Nachrichten über die vorhandene Discord-Anbindung schon kann. Wenn ja: einschalten und dokumentieren, fertig.
2. Sonst ein Modul `server/src/modules/notify/` nach dem Muster von `mention-wake`: Ereignisse abonnieren, Nachricht über die vorhandene Discord-Verbindung senden. Zugangsdaten gibt Vincent selbst in Paperclip ein. Eng mit G2 (Gespräch statt Funkstille) abstimmen, K7 ist dessen erste Stufe.
3. Tests nach dem Muster von `mention-wake/application/use-cases.test.ts`: Ereignis rein, genau eine Nachricht raus, keine doppelte bei Wiederholung.

## Wie prüfen
- Tests grün, Labor mit Test-Webhook, danach echte DM nach Vincents Go.
