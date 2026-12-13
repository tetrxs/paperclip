# 11 Regeln in den Quellcode

## Was

Die allgemeinen Teile der Sofortmaßnahme kommen in den Quellcode, damit jede Instanz sie hat:

- `skills/paperclip/SKILL.md` (Englisch, im Stil des Skills, mit Beispielaufrufen): Übergaben nur als Struktur (Prüfstufe, Fragekarte mit `addresseeAgentId`, `blockedByIssueIds`, `blocked` nur mit anderem Zuständigen; eine @Erwähnung ist nur Information). Ende jedes Laufs: `done`, `in_review` mit Prüfer, `blocked` mit anderem Zuständigen oder `in_progress` mit nächstem Schritt. Auftrag als Mandat: Umkehrbares selbst entscheiden und begründen; Ausfall eines externen Dienstes wie CI ist kein Grund für `blocked`, lokal prüfen.
- Standard-Vorlage für Leitungs-Agenten: Abschnitt "Keep the assignment moving" (Teilaufgaben ohne Zuständigen sofort reparieren, nächsten Schritt anlegen).
- Lokale Adapter: `NODE_ENV` des Servers wird nicht an Agentenprozesse vererbt; ein vom Agenten (Adapter-Konfiguration) gesetztes `NODE_ENV` bleibt.
- Fähigkeiten-Inventar des Runners neu erzeugen.

## Beleg

Fall 5 (über 1000 React-Tests an `act(...)` gescheitert, vier wertlose CI-Runden), Fälle 2, 3 und 6 (Übergaben als Text).

## Referenzen

- `skills/paperclip/SKILL.md`: Weckbehandlung (um Zeile 114), Warten (169, 225), Status Quick Guide (310), Monitore (320), Prüfaufgaben delegieren (341), Abhängigkeiten (360), Interaktionen (406), Schreiben an die Person (582).
- `server/src/services/default-agent-instructions.ts` `loadDefaultAgentInstructionsBundle` (Rollen `ceo`, `default`, nur `AGENTS.md`), `server/src/onboarding-assets/ceo/AGENTS.md`, `onboarding-assets/default/AGENTS.md`.
- `packages/adapter-utils/src/server-utils.ts` `runChildProcess` (vereinigt `sanitizeInheritedPaperclipEnv(process.env)` mit `opts.env`), `sanitizeInheritedPaperclipEnv`.
- `packages/adapters/claude-local/src/server/execute.ts` (baut `env` aus `buildPaperclipEnv`, verteilt `process.env`), gleichartig `packages/adapters/*-local/src/server/execute.ts`.
- Inventar: `packages/paperclip-runner/scripts/generate-capability-inventory.mjs` (`pnpm generate:capability-inventory`, Prüfung `check:capability-inventory`), erwartete Zahlen in `scripts/lib/capability-inventory.mjs`. Vorbild Commit `8e17446e3`.

## Wie entwickeln

1. `NODE_ENV` zentral in `sanitizeInheritedPaperclipEnv` entfernen (wirkt für alle lokalen Adapter); `opts.env` aus der Adapter-Konfiguration setzt es weiterhin. Test zuerst.
2. Skill-Abschnitte schreiben, mit Beispielaufrufen (curl wie im Rest des Skills).
3. `ceo/AGENTS.md` um "Keep the assignment moving" ergänzen.
4. Inventar neu erzeugen, erwartete Zahlen anpassen.

## Wie prüfen

- Unit-Test für `runChildProcess`/Sanitizer: Server-`NODE_ENV` fehlt im Kind, Adapter-`NODE_ENV` bleibt.
- `check:capability-inventory` grün.
- Labor: Prompt-Mitschnitt (`$LAB_HOME/prompts/`) enthält die neuen Regeln; Umgebung des Fake-Agenten ohne `NODE_ENV`.
