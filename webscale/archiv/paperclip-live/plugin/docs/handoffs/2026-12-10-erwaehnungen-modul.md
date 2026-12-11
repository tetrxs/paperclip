# Übergabe 2026-12-10: Feature-Module und Erwähnungen (mention-wake)

## Was gemacht wurde
- Worker auf Feature-Module umgestellt: `src/features/types.ts`, `src/features/index.ts`. Manifest und Worker nutzen die Liste.
- Erstes Modul `mention-wake`: erwähnte Agenten werden geweckt und antworten in der Aufgabe. Abkühlzeit und Obergrenze gegen Ping-Pong.
- ADR 0002, Doku `docs/features/README.md` (neues Modul anlegen) und `docs/features/mention-wake.md`.
- Tests für Erkennung, Regeln, Prompt und Handler (mit SDK-Harness), Registry und Manifest.
- Manifest-Version 0.2.0, Kategorie `automation` ergänzt.
- Leitplanke "Datenquelle bleibt lesend" in `CLAUDE.md` auf den Reiter "Live" präzisiert.

## Was aufgefallen ist
- Paperclip verlor den zweiten `agents.invoke` an einen beschäftigten Agenten. Auf unserer Instanz per Patch behoben, als PR an Paperclip vorgeschlagen. Ohne diesen Fix beantwortete das Modul im Labor nur 4 von 7 Erwähnungen, mit Fix 7 von 7.
- Das Ereignis `issue.comment.created` enthält nur einen Auszug. Das Modul liest den vollen Kommentar nach.

## Was offen bleibt
- Review: Paula (Code), Sven (Capabilities, ADR 0002).
- Installation auf der echten Instanz erst nach Vincents Go.
- Falls Schleifen über Worker-Neustarts auftauchen: Verlauf nach `plugin.state` verlegen (ADR 0002, Entscheidung 4).

## Für die nächste Sitzung
- Aufgaben des Plans `docs/plan/2026-12-10-live-v1.md` laufen unverändert weiter. Das Modul berührt `src/ui/` nicht.
