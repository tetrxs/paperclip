# Paperclip 2026.1207.0: Laborbericht Agenten-Zusammenarbeit

Stand: 10.12.2026, 17:45. Labor: eigene Paperclip-Instanz (gleiche Version, gleiche Prüfsumme wie Produktion), sechs Test-Agenten mit einem nachgebauten Claude-CLI. Gemessen wird ausschließlich über Paperclips eigene Daten (Status, Weckanfragen, Läufe).

## Kurzfassung

Zwei echte Fehler im Quellcode von Paperclip, unabhängig von Einstellungen, Server oder Betriebssystem. Beide lassen sich mit Paperclips eigenen Tests gegen eine echte Datenbank nachstellen. Beide Fixes sind klein und folgen Regeln, die Paperclip an anderer Stelle schon selbst anwendet.

Dazu eine Erweiterung (kein Fehler): ein Plugin, das Agenten auf @Erwähnungen reagieren lässt. Paperclip weckt bei Erwähnungen absichtlich niemanden, deshalb gehört das nicht in einen Bugfix-PR.

## Fehler 1: Übergabe an die nächste Prüfstufe geht verloren

**Was passiert:** Ein Agent gibt seine Aufgabe an die nächste Stufe weiter. Paperclip bricht dabei seinen eigenen Lauf ab. Der Weckruf für den nächsten Agenten kommt Millisekunden bevor die Arbeitsumgebung des alten Laufs freigegeben ist (Produktion: 43 ms). Er wird als „skipped“ abgelegt. Nichts weckt ihn wieder, nur ein Mensch mit „Retry“. Das widerspricht der Regel, die im Code selbst steht (work-intent-outbox, Invariante 4).

**Fix:** Nach dem Aufräumen des abgebrochenen Laufs wird genau dieser eine übersprungene Weckruf einmal neu ausgelöst. Nur wenn die Aufgabe noch offen ist, noch beim selben Agenten liegt und dieser nicht schon arbeitet. Atomar markiert, also höchstens einmal.

**Dateien:** neue Datei `server/src/services/heartbeat/handoff-owner-rewake.ts`, 12 Zeilen in `heartbeat.ts`, 7 neue Tests.

## Fehler 2: Zweiter Plugin-Auftrag an denselben Agenten verschwindet

**Was passiert:** `agents.invoke` (Plugin-SDK) weckt einen Agenten ohne Aufgabenbezug. Paperclip fasst solche Weckrufe für denselben Agenten zusammen. Läuft der Agent schon, landet der zweite Prompt in einem Lauf, der seinen Prompt längst hat, und kommt nie an. Wartet der Lauf noch, überschreibt der zweite Prompt den ersten. `invoke` meldet trotzdem eine Lauf-ID, das Plugin merkt den Verlust nicht.

**Beleg im Labor:** Sven dreimal kurz hintereinander angefragt, ein einziger Lauf, zwei Weckanfragen mit Status „coalesced“, nur die erste Frage beantwortet.

**Fix:** eine Zeile, `allowRunCoalescing: false` in `agents.invoke`. Paperclip macht das für manuelle Weckrufe schon genauso, und der Code sagt an der Stelle selbst, dass neue Eingaben nach dem laufenden Durchgang laufen müssen und nicht hineingemischt werden dürfen.

**Tests:** 3 neue Tests gegen echte Datenbank und echte Lauf-Ausführung. Vorher 3/3 rot, nachher 3/3 grün.

## Messwerte

| Szenario | Original Paperclip | Mit Fix |
|---|---|---|
| Zweistufige Prüfung, 10 Aufgaben | 0/10 fertig, 10 Übergaben verloren | 10/10 fertig, Median 19,5 s, 16 Übergaben gerettet |
| Prüferin lehnt 50 % ab, 10 Aufgaben | 0/10 fertig, alle hängen bei der Prüferin | 10/10 fertig, Median 13,5 s, 11 gerettet |
| Elternaufgabe mit 3 Unteraufgaben, 5 Eltern | 0/5 Eltern fertig, 11/15 Unteraufgaben hängen | 5/5 Eltern und 15/15 Unteraufgaben fertig, Median 19,8 s, 14 gerettet |
| Stress: 30 Aufgaben gleichzeitig | nicht gemessen (schon bei 10 alles hängend) | 30/30 fertig, Median 17,9 s, 44 gerettet, keine doppelten Läufe |
| Selbstheilung ohne Fix | 10 hängende Aufgaben nach über 40 min unverändert | entfällt |

Erwähnungen (Plugin), 9 Fälle:

| | Ohne Plugin | Plugin, Original | Plugin mit Fix 2 |
|---|---|---|---|
| Erwartete Antworten | 0/7 | 4/7 | 7/7 |
| Fälschlich geweckt | 0 | 0 | 0 |
| Median bis Antwort | entfällt | 4,1 s | 4,0 s |

Randfälle Erwähnung: Klartext `@Sven`, klein geschrieben `@sven`, Paperclip-Chip-Format, zwei Agenten in einem Kommentar, Aufgabeninhaber erwähnt (wird nicht doppelt geweckt), Erwähnung im Codeblock, E-Mail-Adresse, Wortteil: alle korrekt. Ping-Pong zweier Agenten, die sich gegenseitig erwähnen: stoppt nach einer Runde je Agent.

## Prüfungen am Code

| Prüfung | Ergebnis |
|---|---|
| Neue Tests (10) | alle grün, vorher die Fehler reproduziert |
| Verwandte Testsuiten | 855/855 (Fix 1) und 449/449 in 20 Dateien (Fix 2) grün |
| Vollständiger Typecheck | 0 Fehler |
| Übersetzte Originaldatei gegen npm-Paket | byte-gleich (bis auf Sourcemap-Kommentar) |
| Patch gegen npm | Fix 1: 4 Stellen; Fix 2: 1 Zeile |

## Stand Produktion (Nachtrag 10.12., abends)

- Fix 1 seit 16:38 eingespielt, Fix 2 seit 17:25. Beide Prüfsummen stimmen mit den Labordateien überein, Paperclip gesund, Plugins „Changes“ und „Docs“ aktiv.
- Rückwege: `/root/paperclip-patches/handoff-rewake/zurueck.sh` und `/root/paperclip-patches/invoke-own-run/zurueck.sh`.
- Ein Paperclip-Update installiert in einen neuen Versionsordner. Die Patches werden dabei nicht überschrieben, fehlen aber in der neuen Version. Vor einem Update prüfen, ob Paperclip die Fehler inzwischen selbst behoben hat.
- Auffällig: WEB-56 steht seit 14:37 bei Cheff auf „in_progress“ ohne laufenden Lauf. Nicht angefasst.

## Upstream (offizielles Paperclip-Repository)

- **Fix 1 ist dort bekannt:** Issues #13532, #17078, #18315, #18679, offene PRs #15019, #16966, #18510, #23178. Keiner hat ein Maintainer-Review. #23178 hat Greptile 5/5 und löst den Fall sauberer (Weckruf wird zurückgestellt statt verworfen). Ein eigener PR wäre laut CONTRIBUTING.md eine Dublette. Stattdessen: Kommentar mit unseren Messwerten an #23178 (Entwurf `comment-23178.md`).
- **Fix 2 ist neu:** kein Issue, kein PR gefunden. Branch `fix/plugin-invoke-own-run` auf aktuellem master, auf master geprüft: ohne Fix 3/3 Tests rot, mit Fix grün, 449 verwandte Tests grün, Typecheck 0 Fehler. PR-Text nach Vorlage: `pr-invoke-body.md`.
- Bekannte Schwäche unseres Fix 1 (wie bei #15019 von Greptile bemängelt): Der Weckruf wird markiert, bevor das Wecken gelungen ist. Scheitert das Wecken, bleibt er liegen wie ohne Patch. Nicht schlechter als vorher.

## Plugin (privat)

- Erwähnungen sind als Feature-Modul `mention-wake` im Live-Plugin: tetrxs/paperclip-live, PR #3, Branch `feat/mention-wake`. ADR 0002, Anleitung für weitere Module, 35 Tests grün.
- Review durch Paula und Sven, Merge durch Cheff, Installation auf der echten Instanz erst nach deinem Go.

## Offen

- PR für Fix 2 und Kommentar zu #23178 unter deinem GitHub-Konto einreichen (Freigabe der Texte).
- Plugin-PR #3 durch das Team prüfen lassen, danach Installation.
- Beobachtung am Rand, nicht bewiesen: `agents.sessions.sendMessage` nutzt dasselbe Zusammenfassen. Zwei schnelle Nachrichten in einer Plugin-Sitzung könnten genauso verloren gehen. Noch nicht getestet.

## Dateien

- `0001-fix-heartbeat-re-admit-the-next-owner-s-wake-lost-to.patch`
- `0002-fix-plugins-give-every-agents.invoke-prompt-its-own-.patch`
- Branch `fix/legacy-handoff-owner-rewake` auf Tag v2026.1207.0
