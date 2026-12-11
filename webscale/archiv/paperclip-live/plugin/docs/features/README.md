# Feature-Module

Der Worker besteht aus Modulen unter `src/features/<id>/`. Entscheidung und Begründung: `docs/adr/0002-erwaehnungen-wecken-agenten.md`, Entscheidung 1.

| Modul | Zweck | Doku |
|---|---|---|
| `mention-wake` | weckt erwähnte Agenten, damit sie antworten | `mention-wake.md` |

Der Reiter "Live" ist kein Worker-Modul. Er liegt in `src/ui/` und braucht keinen Worker (ADR 0001).

## Neues Modul anlegen

1. Ordner `src/features/<id>/` anlegen. `<id>` in Kleinbuchstaben mit Bindestrichen.
2. Fachlogik in reine Dateien ohne Paperclip-Abhängigkeit (Beispiel: `parse.ts`, `policy.ts`). Nur der Handler spricht mit `ctx`.
3. In `index.ts` ein `WorkerFeature` exportieren: `id`, `capabilities`, `setup(ctx)`.
4. Das Modul in `src/features/index.ts` in `workerFeatures` eintragen.
5. Tests unter `tests/features/<id>/`, Handler mit `createTestHarness` aus dem SDK.
6. Erwartete Capabilities in `tests/plugin.spec.ts` ergänzen.
7. Neue Capabilities in einer ADR begründen. Sven prüft sie.
8. Kurzdoku `docs/features/<id>.md` und Zeile in der Tabelle oben.

## Regeln

- Module teilen keinen Zustand und rufen sich nicht gegenseitig auf.
- Ein Modul darf beim Start nicht abstürzen, wenn Host-Daten fehlen. Fehler loggen und weitermachen.
- Kein Modul ändert Status oder Zuständigkeit einer Aufgabe, außer eine ADR erlaubt es ausdrücklich.
