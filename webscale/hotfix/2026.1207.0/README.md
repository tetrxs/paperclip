# Hotfix für Paperclip 2026.1207.0 (ohne unseren Fork)

Die zwei Fehlerbehebungen aus `webscale/CHANGES.md` für eine normale npm-Installation von Paperclip 2026.1207.0, ohne den Rest des Forks.

| Fix | Wirkung | Dateien |
|---|---|---|
| Übergabe-Weckruf | Gibt ein Agent seine eigene Aufgabe an den Nächsten weiter, startet der Nächste wirklich (vorher blieb die Aufgabe hängen, bis jemand "Retry" drückte). Betrifft Agenten im Laufzeitmodus `legacy`. | `heartbeat.js.patch`, `handoff-owner-rewake.js` |
| Eigener Lauf pro `agents.invoke` | Prompts, die ein Plugin an einen Agenten schickt, gehen nicht mehr verloren, wenn der Agent gerade arbeitet. | `plugin-host-services.js.patch` |

## Anwenden

```bash
sh apply.sh                 # findet die Installation selbst, sonst Pfad zu node_modules/@paperclipai/server angeben
# danach Paperclip neu starten, wenn kein Lauf aktiv ist
```

`apply.sh` prüft jede Datei per SHA-256 vor und nach der Änderung, bricht ohne Änderung ab, wenn etwas nicht passt, legt eine Sicherung an und lässt sich gefahrlos zweimal ausführen. Zurück: `sh rollback.sh <Sicherungsordner>`, dann neu starten.

Quelle der Änderungen: Commits `e4a9d7549` (Übergabe) und `563b4abe5` (agents.invoke) im Branch `webscale/2026.1207`.
