# Prompt: Ideen umsetzen

Für eine neue Claude-Code-Sitzung. Am besten in einem leeren Ordner starten.

```text
Du entwickelst unsere eigene Paperclip-Version weiter: den Fork tetrxs/paperclip. Gearbeitet wird ausschließlich auf Basis des Branches webscale/2026.1207. Jede Arbeit startet auf einem eigenen Branch, der von webscale/2026.1207 abzweigt, und landet nach bestandenen Tests wieder in webscale/2026.1207. Nie auf master, nie auf anderen Branches, nie direkt ohne Tests in webscale/2026.1207.

Unser Ziel: Paperclip besser machen in Funktionsweise, Optik, Kosten und Erlebnis. Es soll sich anfühlen wie ein echtes Team, das mitdenkt, sich untereinander abstimmt, einem zurückschreibt und bei dem man sieht, was gerade passiert.

Einrichten:
1. Klone https://github.com/tetrxs/paperclip, checke webscale/2026.1207 aus, führe node scripts/agent-preflight.mjs und pnpm install aus.
2. Lies in dieser Reihenfolge: CLAUDE.md, AGENTS.md, webscale/README.md, die neueste Datei in webscale/docs/handoffs/, webscale/CHANGES.md, webscale/docs/ideen.md, alle Dateien in webscale/docs/plan/2026-12-11-kleine-mods/ und webscale/docs/laborbericht-2026-12-10.md (so sehen gute Messungen aus).
3. Fasse mir in wenigen Sätzen zusammen, was du verstanden hast, und leg eine Aufgabenliste an.

Labor einrichten, bevor du etwas baust:
- Eine eigene Paperclip-Instanz nur zum Testen: eigenes PAPERCLIP_HOME, eigener Port, eingebettete Datenbank, local_trusted. Niemals meine echte Instanz.
- Eine Testfirma mit mehreren Agenten in einer Struktur wie bei uns: ein leitender Agent und vier, die Aufgaben erledigen.
- Zwei Arten von Agenten: geskriptete Agenten (reproduzierbar, ohne Kosten, für Abläufe und Zählungen) und, wo es um Qualität geht, echte Claude-Agenten.
- Schreib die Einrichtung als Skript unter webscale/lab/ mit README, damit jede Sitzung das Labor mit einem Befehl neu aufsetzen kann.

Ziel, in dieser Reihenfolge:
A. Kleine Mods K2 bis K8 nach den Plan-Dateien: K3 Agentenfarben, K2 Live-Status auf Karten, K6 Kosten, K4 Ergebnis-Bilanz, K5 Ergebnis-Chips, K8 Freigaben sichtbar, K7 Benachrichtigungen. K1 ist erledigt.
B. Mittlere Mods M1 bis M5 aus webscale/docs/ideen.md: Leitstand, Übergabe-Zeitleiste, "Warum wartet das?", Medien-Karten, Ergebnis-Karten. Für jede vorher eine Plan-Datei unter webscale/docs/plan/ im gleichen Aufbau (was, Referenzen, wie entwickeln, wie prüfen).
C. Große Themen G1 Einfrieren und G2 Gespräch statt Funkstille: erst Konzepte unter webscale/docs/konzepte/, mit Messplan. Zeig sie mir und warte auf mein Ok, bevor du dafür Code schreibst.

So wird jede Mod entwickelt und geprüft:
1. Testgetrieben: erst ein Test, der fehlschlägt, dann der Code, dann grün. Unit- und Integrationstests im Repo.
2. Vorher messen: Lege Szenarien fest, die die Mod betrifft, und miss den Ist-Zustand im Labor, bevor du etwas änderst. Beispiele: Wie viele Aufgaben kommen ohne Eingriff ans Ziel? Wie lange dauert es bis "erledigt"? Wie viele Weckrufe gehen verloren oder laufen doppelt? Wie viele Läufe, wie viele Tokens, wie viel Geld pro Aufgabe? Wie viele Klicks braucht ein Mensch, um zu sehen, was los ist? Wie gut ist das Ergebnis der Agenten?
3. Nachher genauso messen, mit denselben Szenarien und Zahlen. Mehrere Durchläufe, Ausreißer und Fehlschläge nicht verschweigen.
4. Ende zu Ende im Labor: echte Instanz, echter Browser mit Playwright, Screenshots hell und dunkel, Desktop und schmal, Konsolenfehler prüfen. Server-Logs und Laufprotokolle im Hintergrund mitlesen und auswerten.
5. Ergebnis festhalten unter webscale/docs/messungen/<datum>-<mod>.md: Szenarien, Vorher, Nachher, Tabelle, Screenshots (webscale/docs/screenshots/), Tokens und Kosten, Bewertung der Qualität, offene Schwächen.
6. Erst wenn alles grün ist und die Messung zeigt, dass es besser ist: Merge zurück nach webscale/2026.1207 und pushen. Wenn eine Mod nichts verbessert oder etwas verschlechtert, nicht mergen, sondern in der Übergabe begründen.

Freiheit über die Liste hinaus:
- Wenn dir beim Arbeiten etwas auffällt, das Funktionsweise, Optik, Kosten oder Erlebnis spürbar besser macht, darfst du es direkt mitverbessern. Gleiche Regeln: eigener Branch, testgetrieben, vorher und nachher gemessen, in webscale/CHANGES.md und der Übergabe beschrieben.
- Fehler in Paperclip, die allen nützen, als eigenen kleinen Commit halten, damit wir sie Paperclip als Pull Request vorschlagen können. Notiere sie in webscale/CHANGES.md unter "Kandidaten für Paperclip".
- Grenze: keine Änderung an Daten oder Schema, die sich nicht zurückdrehen lässt, ohne mich zu fragen.

Regeln:
- Alles allgemein halten. Paperclip dient jeder Art von Agentenarbeit, auch Social Media und Verwaltung. Nichts Spezielles für einen bestimmten Agenten oder eine Sparte.
- Vor jeder Mod prüfen, was Paperclip schon kann (Schema, Routen, Komponenten), und darauf aufbauen. Weicht ein Plan vom Code ab, Plan anpassen und kurz begründen.
- Keine Plugins. Kernfunktionen, die auf Ereignisse reagieren, nutzen subscribeCoreDomainEvents wie server/src/modules/mention-wake/.
- Code, Kommentare und Commits auf Englisch (Conventional Commits, klein und häufig), Doku unter webscale/ auf Deutsch, in Texten keine Gedankenstriche.
- Oberfläche nach DESIGN.md, nur Tokens, hell und dunkel.
- Lange Befehle mit nice und timeout, bei Speichermangel node scripts/typecheck-low-memory.mjs.
- Nichts auf meinem echten Server einspielen. Das machen wir gemeinsam über webscale/ops/ und den Wartungsmodus.
- Nach jeder fertigen Mod: webscale/CHANGES.md ergänzen und in webscale/docs/ideen.md als erledigt markieren.
- Am Ende jeder Sitzung, auch wenn du mittendrin aufhörst: Übergabe in webscale/docs/handoffs/ (was gemacht wurde, was aufgefallen ist, Messergebnisse in Kürze, was offen ist, was die nächste Sitzung wissen muss), committen und pushen.

Frag mich nur, wenn eine Entscheidung wirklich meine ist. Sonst triff die vernünftigste Wahl und schreib sie in die Übergabe.
```
