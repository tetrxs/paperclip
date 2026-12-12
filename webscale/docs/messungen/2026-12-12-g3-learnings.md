# Messung G3 L2: Gemeinsame Learnings pro Kopplung (2026-12-12)

## Frage
Aus dem Experiment `2026-12-12-g3-lernen.md`: Ein Learning kam nur als Gesprächsaufgabe beim erwähnten Agenten an, es gab keinen Rundruf und keinen gemeinsamen Ort. Lässt sich das so lösen, dass jeder Agent auf beiden Seiten die Learnings kennt, ohne dass jemand geweckt wird?

## Was gebaut ist
- Pro Kopplung eine Liste kurzer Learnings (höchstens 500 Zeichen, höchstens 200 pro Kopplung). Neue Tabelle `federation_learnings`, Migration 0517, nur hinzugefügt.
- Schreiben: Menschen im Reiter Partners ("Shared learnings"), Agenten per `POST /api/companies/<firma>/projects/<projekt>/federation/learnings` mit `{"text": ...}`. Ohne `linkId` geht es an alle aktiven Partner des Projekts.
- Jedes Learning geht als Nachricht der Art `learning` über den signierten Kanal, auch hinter der Firewall (Abholen).
- Lesen: Der Abschnitt "Partners" in jedem Aufgabenprompt des geteilten Projekts zeigt die 12 neuesten Learnings mit Autor und Seite und erklärt, wie man selbst eins teilt.
- Zurücknehmen kann nur die Seite, die es geschrieben hat. Die andere Seite bekommt das mit.
- Kein Weckruf, keine Aufgabe, kein Zähler für Gesprächswechsel. Pausieren friert auch Learnings ein.

## Aufbau
Labor A und Labor B (B hinter der Firewall, holt ab), Zustand `/home/lab/g3fw.json`. Skript `webscale/lab/verbund/lernen2.mjs`, Screenshots `webscale/lab/verbund/lshot.mjs`. Der Fake-Agent kann jetzt `{"learning": "..."}`.
Emil bei A und Emil bei B teilen je ein Learning aus ihrer Aufgabe. Danach bekommen Paul (B) und Lena (A) eine neue Aufgabe im geteilten Projekt; geprüft wird ihr Prompt. Zum Schluss nimmt ein Mensch bei A sein Learning zurück.

## Ergebnis (3 Läufe)

| | Vorher (Erwähnung, `2026-12-12-g3-lernen.md`) | Nachher (gemeinsame Learnings) |
|---|---|---|
| Wer kennt das Learning | nur der erwähnte Agent | jeder Agent beider Seiten im geteilten Projekt (Paul und Lena: 3 von 3 Läufen ja) |
| Neue Aufgaben pro Learning | 1 Gesprächsaufgabe beim Empfänger | 0 (alle 3 Läufe) |
| Geweckte Agenten | der Empfänger | keiner |
| Nachrichten pro Learning | 3 (Learning, Dank, Abschluss) | 1 |
| Bei der anderen Seite, ab Aufgabenstart (inkl. Agentenstart) | 0,1 bis 0,2 s ab Kommentar | 3,3 bis 4,1 s ab Aufgabe; der Kanal selbst wie bisher |
| Zurücknehmen | nicht möglich | weg bei der anderen Seite nach 1,6 bis 3,0 s |
| Interne Notiz in derselben Aufgabe | blieb daheim | blieb daheim |
| Konsolenfehler (8 Screenshots) | | 0 |

## Tests
- Verbund-Integrationstest (zwei Paperclips, echte Datenbank): neuer Fall "shares learnings with every agent of the partner project; only the writer takes one back". Verbund, Prompt-Abschnitt, OpenAPI: 83 grün.
- UI: `FederationLearnings.test.tsx` 2 grün, Typecheck grün.

## Grenzen, ehrlich
- Ob ein echtes Modell sinnvolle Learnings schreibt und sie beachtet, misst das nicht. Der Prompt erklärt es; die Messung mit echten Agenten steht weiter aus.
- 12 Learnings im Prompt. Ältere bleiben im Reiter sichtbar, aber Agenten sehen sie nicht mehr.
- Jeder Agent der Firma darf Learnings teilen, nicht nur geteilte Agenten. Gefühlt richtig: das Wissen gehört dem Projekt.
