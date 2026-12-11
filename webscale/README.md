# Webscale-Arbeitsbereich im Fork

Hier liegt alles, was zu unserem Fork gehört und nicht Teil von Paperclip selbst ist.

| Pfad | Inhalt |
|---|---|
| `CHANGES.md` | jede unserer Änderungen, wo sie im Code steht, Stand bei Paperclip |
| `BASE_VERSION`, `BASE_COMMIT` | Paperclip-Stand, auf dem wir aufsetzen |
| `docs/adr/` | Entscheidungen |
| `docs/ideen.md` | was als Nächstes kommt, nach Aufwand |
| `docs/plan/` | Umsetzungspläne, eine Datei pro Schritt: was, Referenzen, wie entwickeln, wie prüfen |
| `docs/handoffs/` | Übergaben am Ende jeder Sitzung |
| `ops/` | bauen, einspielen, zurückdrehen |

## Arbeitsweise

- Lies zuerst: diese Datei, die letzte Übergabe in `docs/handoffs/`, die betroffenen ADRs.
- Paperclips Regeln gelten: `AGENTS.md`, `DESIGN.md`, `rules/*.mdc`.
- Branches von `webscale/2026.1207`, Pull Request zurück dorthin. Nie direkt auf den Arbeitszweig.
- Conventional Commits auf Englisch, klein und häufig. Code, Kommentare, Branch-Namen, PR-Titel auf Englisch, Doku hier auf Deutsch.
- Testgetrieben. Oberfläche zusätzlich im Browser prüfen, hell und dunkel.
- Neue Funktionen allgemein halten: Paperclip dient jeder Art von Agentenarbeit, nicht nur Software.
- Kernfunktionen, die auf Ereignisse reagieren, nutzen `subscribeCoreDomainEvents` (Beispiel `server/src/modules/mention-wake/`), keine Plugins.
- Am Ende jeder Sitzung eine Übergabe in `docs/handoffs/`: was gemacht wurde, was aufgefallen ist, was offen ist, was die nächste Sitzung wissen muss.
- Auf den echten Server kommt etwas erst nach Vincents Go, über `ops/` und den Wartungsmodus.

## Prüfen

```bash
pnpm install
pnpm verify                                   # betroffene Tests
pnpm --filter @paperclipai/server exec vitest run src/modules/mention-wake
pnpm --filter @paperclipai/ui exec vitest run src/components/task-chat src/components/maintenance
pnpm check:module-boundaries
```
