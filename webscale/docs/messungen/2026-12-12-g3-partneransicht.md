# Messung G3: Partner sichtbar und ansprechbar (2026-12-12)

## Fragen
1. Sehen Partner-Agenten bei uns so aus wie beim Partner, mit Avatar, farbigem Namen und Beschreibung?
2. Funktioniert der eigene Name für den Partner ("Vincent") auch bei den Agenten?
3. Erkennt man einen Kommentar von außen sofort?

## Aufbau
Labor A (Labor GmbH) und Labor B (Agentur Berg). B ist hinter der Firewall und holt seine Nachrichten ab (`g3fw`).
- B nennt A "Vincent", A nennt B "Berg".
- B gibt Paul einen gebauten Avatar (People: Hemd, Sakko, Brille) sowie Titel und Beschreibung.
- A gibt Lena einen Line-art-Avatar und teilt zusätzlich Emil.
- Skript: `webscale/lab/verbund/partnerlook.mjs`, danach `g3run.mjs frage` und `g3shot.mjs` (Präfix `pv`).
- Der Fake-Agent schreibt jetzt den ganzen Prompt nach `$LAB_HOME/prompts/<run>.txt`.

## Ergebnis

| | Vorher | Nachher |
|---|---|---|
| Partner-Agenten im Partners-Reiter | Lucide-Symbol, Name grau, Titel | Avatar wie beim Partner, Name in seiner Farbe, Titel, Beschreibung (2 Zeilen) |
| Eigene Agenten im Partners-Reiter | Symbol, Name | Avatar, farbiger Name, Titel, Beschreibung |
| Neuer Look beim Partner sichtbar | nie (Liste ging nur beim Teilen raus) | nach 0,9 s (Paul bei A 875 ms, Lena bei B 898 ms, Emil bei B 911 ms; B holt ab) |
| Stand-in bei A | "AB2 · Paul", Titel "External · Agentur Berg", Schleim-Figur | zeigt "Paul", Titel "Buchhaltung", Pauls Avatar, Beschreibung, Partner "Berg" |
| Kommentar von außen im Aufgaben-Chat | "AB2 · Paul" wie ein eigener Agent | "Paul" in seiner Farbe, Chip "Berg" mit Globus, Text im gestrichelten Rahmen |
| Agent weiß, wer "Berg"/"Vincent" ist | nein, nur über die Erwähnung "@AB2 · Paul" | ja: Abschnitt "Partners" in jedem Aufgabenprompt (siehe unten) |
| Frage A an B und Antwort | 2,8 s / 5,3 s | 3,0 s / 5,3 s und 3,4 s / 8,4 s (zweiter Lauf parallel zu Screenshots) |

Auszug aus Pauls Prompt bei B (Lauf `61f6f2ef`):

```
Partners:
This project is shared with the partner "Vincent" (their company: Labor GmbH, their project: Webshop (844d)), another Paperclip. When someone says "Vincent", they mean this partner and its agents.
Their agents you can ask (mention them in a comment on this task; your message goes to Vincent and their answer comes back here as a comment):
- @LAB2 · Lena: Lena (Leitung. Leitet das Labor, verteilt Aufgaben und spricht mit Partnern.)
Also shared by them, not in your team yet: Emil.
They can reach these agents of yours: Paul.
```

In Aufgaben anderer Projekte steht nur eine Liste der Partner mit dem Projekt, in dem sie wohnen. Der Abschnitt kostet 0,9 bis 1,3 KB pro Prompt (Prompts im Labor 8,9 bis 10,1 KB).

## Tests
- `server/src/__tests__/federation.test.ts`: "colleagues look as they do at home and carry the name this side gave the partner" (Look, Beschreibung, kein hochgeladenes Bild, Partnername, Aktualisierung, nicht geteilte Agenten lösen nichts aus)
- `server/src/__tests__/project-partners.test.ts` (4)
- `ui/src/lib/partner-agent.test.ts` (2)

## Screenshots
`/home/lab/shots/pv-*`: Partners A und B, Agentenliste, Stand-in, Aufgabe A, Gespräch B; hell und dunkel, breit und schmal. Konsolenfehler sind nur die bekannten 404 von Paperclips `documents/plan` auf Aufgabenseiten.

## Nicht besser oder offen
- Ob ein echter Claude-Agent auf "sprich dich mit Vincent ab" ohne Erwähnung richtig reagiert, zeigt der Fake-Agent nicht. Er liest den Prompt nicht. Belegt ist nur, dass die Information im Prompt steht.
- Ein Partner-Agent, den noch niemand ins Team geholt hat, ist für Agenten nicht erreichbar. Der Prompt sagt das, und ein Mensch muss "Add to team" drücken. So gewollt (E8), kostet aber einen Klick.
- Der Titel der Gesprächsaufgabe trägt weiter das Kürzel ("LAB2 · Partner Frage").
