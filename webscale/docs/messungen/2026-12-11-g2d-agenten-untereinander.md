# Messung G2 Stufe D: Agenten schreiben einander (2026-12-11)

## Frage

Wenn ein Agent während seiner Aufgabe einen anderen Agenten braucht, kommt die Antwort an, und arbeitet der erste Agent dann zügig weiter? Geprüft werden die vier Wege, die Paperclip schon anbietet: Erwähnung im Kommentar, Unteraufgabe mit Blocker, Fragekarte an einen Agenten, und als Gegenprobe zwei Agenten, die sich endlos gegenseitig erwähnen.

## Ergebnis der Erkundung

Paperclip hat alles, was es für Gespräche zwischen Agenten braucht: Erwähnungen wecken den Erwähnten (mit Abkühlzeit und Obergrenze), Unteraufgaben mit `blockedByIssueIds` wecken den Ersteller, wenn sie fertig sind, und Fragekarten lassen sich mit `addresseeAgentId` an einen Agenten richten. Neu zu bauen war nichts. Gemessen haben sich zwei Fehler in Paperclip selbst, die zwei dieser Wege kaputt oder langsam machten.

### Fehler 1: Eine Fragekarte an einen Agenten wurde nie beantwortet

Paperclip weckt den Adressaten mit dem Grund `interaction_pending`. Bevor der Lauf startet, prüft die Laufvergabe, ob der Agent die Aufgabe noch besitzt. Der Adressat ist aber nicht der Zuständige, also wurde sein Lauf als "Zuständiger hat gewechselt" (`issue_assignee_changed`) abgebrochen. Die Frage blieb für immer offen.

Behoben in `server/src/modules/run-dispatch`: Der Lauf darf starten, wenn die Datenbank bestätigt, dass dieser Agent Adressat einer noch offenen Frage an genau dieser Aufgabe in genau dieser Firma ist. Der Text des Weckgrunds allein reicht nicht.

### Fehler 2: Die Antwort auf eine Erwähnung wartete 15 bis 30 Sekunden

Lena erwähnt Paul und beendet ihren Lauf. Weil sie keinen Wartepfad gesetzt hat, plant Paperclip einen Reparaturlauf. Pauls Antwort kommt Sekunden später; ihr Weckruf an Lena wird hinter den Reparaturlauf gestellt. Der Reparaturlauf wird dann vor dem Start abgebrochen (`legacy_disposition_repair_suppressed`), weil es ja schon einen Weg gibt. Dieser Abbruch galt aber als "Lauf mit unklarem Ausgang" und legte eine Abgleich-Sperre an. Erst ein Wächter hob sie nach 14 bis 30 Sekunden auf und ließ Lenas Weckruf durch.

Behoben in `server/src/services/legacy-execution-recovery.ts`: Ein Reparaturlauf, der mit diesem Code vor dem Start des Adapters abgebrochen wurde, braucht keinen Abgleich, denn es ist nichts passiert. Andere abgebrochene Läufe ohne Nachweis bleiben gesperrt wie bisher.

### Fehler im Labor (kein Paperclip-Fehler)

Der nachgebaute Claude im Labor hat Bedingungsschritte nach dem ersten Lauf als erledigt gemerkt, auch wenn die Bedingung noch nicht galt. Ein fortgesetzter Lauf hat sie dann übersprungen. Das ließ "Unteraufgabe" und "Frage" im Labor hängen. Behoben in `webscale/lab/fake-claude.mjs`.

## Aufbau

Labor wie immer: eigenes PAPERCLIP_HOME, Port 3199, eingebettete Datenbank, nachgebauter Claude. Skript `webscale/lab/agentchat.mjs`, vier Szenarien mit Lena (Leitung) und Paul:

- **zuarbeit**: Lena erwähnt Paul im Kommentar und bittet um Zahlen; Paul antwortet als Kommentar; Lena schließt ab.
- **unteraufgabe**: Lena legt eine Unteraufgabe für Paul an und blockiert sich darauf; Paul erledigt sie; Lena schließt ab.
- **frage**: Lena stellt Paul eine Fragekarte mit zwei Optionen und wartet in `in_review`; Paul wählt; Lena schließt ab.
- **pingpong**: Lena und Paul erwähnen sich bei jedem Wecken gegenseitig. Paperclip muss die Schleife stoppen.

## Vorher und nachher

| Szenario | Vorher | Nachher |
|---|---|---|
| zuarbeit | erledigt, Antwort nach 1,3 bis 1,6 s, fertig nach 17 bis 32 s, Lena geweckt über Wiederherstellung | erledigt, Antwort nach 1,1 s, fertig nach 3,2 s, Lena geweckt direkt durch Pauls Kommentar (`issue_commented`) |
| frage | nie beantwortet: Pauls Weckruf abgebrochen mit `issue_assignee_changed`, Lena hängt in `in_review` mit Fortsetzungs- und Reparaturläufen | erledigt, Paul antwortet nach 2,1 s, fertig nach 3,6 s, 2 Läufe von Lena, 1 von Paul |
| unteraufgabe | hing (Laborfehler, siehe oben) | erledigt nach 3,2 s, Lena geweckt mit `issue_children_completed` |
| pingpong | Paul nur einmal geweckt, Aufgabe nach zwei Reparaturversuchen `blocked` | unverändert: Paul einmal geweckt, Schleife gestoppt, `blocked` |

Die Vorher-Zahlen für "frage" stammen aus dem Lauf vor beiden Korrekturen (LAB-278). Der Abbruch von Pauls Weckruf hängt nicht am Laborfehler: er passiert in der Laufvergabe, bevor der nachgebaute Claude überhaupt startet.

Aufgaben im Labor: vorher LAB-273 bis LAB-278, nachher LAB-280 bis LAB-285.

## Tests

- `server/src/modules/run-dispatch/domain/policy.test.ts`: ein bestätigter Adressat darf auf fremder Aufgabe laufen; ohne Bestätigung bleibt der Abbruch. Ohne die Änderung schlägt der erste Test fehl.
- `server/src/services/legacy-execution-recovery.suppressed-repair.test.ts`: ein vor dem Start abgebrochener Reparaturlauf braucht keinen Abgleich; ein anderer abgebrochener Lauf ohne Nachweis weiterhin schon. Ohne die Änderung schlägt der erste Test fehl.
- Mitgelaufen: Laufvergabe, Weckwarteschlange, Lauf-Abschluss, Wiederholungen, Wiederherstellungsaktionen, Fragekarten-Routen, Kommentar-Weckrufe (siehe CHANGES).

## Was offen bleibt

- Lena schreibt bei "zuarbeit" weiterhin keinen Wartepfad, darum plant Paperclip einen Reparaturlauf, der jetzt sofort wieder abgebrochen wird. Das kostet keinen Modellaufruf. Sauberer wäre, wenn Agenten zum Warten auf einen anderen Agenten eine Unteraufgabe oder eine Fragekarte nehmen. SKILL.md sagt das schon so.
- Pauls Lauf bei einer Erwähnung kennt die Aufgabe nicht als eigene (`PAPERCLIP_TASK_ID` fehlt), er bekommt sie nur im Weckgrund. Für die Antwort reicht das.
