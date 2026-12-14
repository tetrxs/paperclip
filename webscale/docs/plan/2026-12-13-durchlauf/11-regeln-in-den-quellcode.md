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

## Nachtrag

Abweichungen und Entscheidungen bei der Umsetzung (14.12.):

1. `NODE_ENV` wird zentral in `sanitizeInheritedPaperclipEnv` entfernt. Die anderen Stellen in den Adaptern, die `process.env` verteilen (claude, codex, grok, cursor, gemini), dienen nur Proben, der Modellauswahl oder der Abrechnung; gestartet wird jeder Agent über `runChildProcess`. Ein `NODE_ENV` aus der Adapter-Konfiguration kommt weiter an (Test).
2. Der Skill hatte aus der Zeit vor Schritt 02 noch die Regel, ein echter Blocker gehöre einem selbst, und Agenten dürften kein Board und keinen anderen Agenten als Owner setzen. Das widerspricht Schritt 02 (422 `blocked_owner_is_self`). Die Regel ist in `SKILL.md` und `references/api-reference.md` ersetzt: Owner ist jemand anderes (`{agentId}`, `{userId}` oder `"board"`), mit Beispielen. Neu ist der Abschnitt "Hand-offs and the end of every run".
3. Nur `ceo/AGENTS.md` bekommt "Keep the assignment moving". `default-agent-instructions.ts` lädt für die Rolle `ceo` nur diese Datei; `HEARTBEAT.md` wird nicht geladen und bleibt unverändert.
4. `pnpm generate:capability-inventory` braucht einen Eval-Korpus, den es hier nicht gibt. Die Skill-Zeilen sind wie im Vorbild `8e17446e3` über `buildSkillInventory` neu gebaut (178 auf 179 Fähigkeiten), die drei Prüfungen des Runners sind grün.
5. Neuer Befund, behoben: Paperclip legt installierte Skills seit dem Upstream-Commit `0e15c9207` (paperclipai/paperclip#18334) als unveränderliche Versionen ab. Ein mitgelieferter Skill (`paperclip_bundled`) blieb danach für immer auf der Version, mit der er in der Firma installiert wurde. Ein Server-Update erreichte bestehende Firmen nicht mehr; Lieferungen über Releases (`skills-releases/paperclip`) lassen sich nur pro Agent mit dem Beta-Schalter anheften, und eine neue Version eines mitgelieferten Skills kopiert die aktuelle Version statt der Dateien. Im Labor bekamen deshalb alle Agenten nach Schritt 11 weiter den alten Skill. Behoben in `company-skills.ts`: jeder Prozess veröffentlicht die mitgelieferten Dateien einmal je Firma; ist der Inhalt gleich, bleibt die aktuelle Version (`reuseCurrentVersion`). Ein Lauf, dessen Auswahl einen mitgelieferten Skill enthält, frischt den Bestand einmal je Prozess auf, bevor er die installierte Auswahl wiederverwendet. Angeheftete Versionen bleiben. Ich habe den Weg über ein Release mit Neuauswahl ausprobiert und verworfen: es gibt dafür keinen Knopf und keine API, die eine mitgelieferte Version zur aktuellen macht.
6. Labor: `fake-claude.mjs` schreibt je Lauf `$LAB_HOME/envs/<runId>.json` mit `NODE_ENV` und dem eingehängten Skill. Der Skill kommt bei `claude_local` nicht im Prompt an, sondern als Datei unter `--add-dir` (`claude-prompt-cache/<hash>/.claude/skills/paperclip/SKILL.md`); der Prompt-Mitschnitt aus dem Plan ist dafür der falsche Ort.
7. Der Skill beschreibt das Wecken eines Agenten als Owner einer Blockade. Bis Schritt 07 wird dessen Lauf noch mit `issue_assignee_changed` abgebrochen (Befund aus Schritt 06); der Text gilt also erst ganz, wenn Schritt 07 gemergt ist.
