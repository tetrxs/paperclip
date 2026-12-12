# Git-Installation aus unserem Repository (2026-12-12)

Frage: Kann ein Kollege Paperclip mit unseren Änderungen direkt aus `tetrxs/paperclip` installieren und später aktualisieren?

## Aufbau

- Installer: veröffentlichtes `paperclipai@latest` (2026.1207.0, unsere Basis), `npx paperclipai@latest install --repo tetrxs/paperclip --ref <Zweig> --yes`.
- Eigenes `HOME` und `PAPERCLIP_HOME` unter `/home/user/relhome`, Port 3599. Keine Verbindung zu einer echten Instanz.
- Rust aus rustup, Node 24, 16 GB Arbeitsspeicher, beide Labore währenddessen gestoppt.
- `npm_config_workspace_concurrency=1 CARGO_BUILD_JOBS=2 PAPERCLIP_TYPECHECK_LOW_MEMORY=1`.

## Was scheiterte und wie es behoben ist

Paperclips eigener Release-Weg (`scripts/release.sh`) bereitet vor dem Verpacken einiges vor und packt mit `--ignore-scripts`. Der Git-Installer tut beides nicht. Deshalb scheiterte die Installation aus dem Repository an mehreren Stellen, auch ohne unsere Änderungen. Alle Korrekturen liegen in unserem Repository, denn der Installer führt die Skripte des Repositories aus.

| Schritt | Fehler | Korrektur | Commit |
|---|---|---|---|
| Bau des Runners | `spawn cargo ENOENT` | Rust installieren (Anleitung) | |
| Bau des Runners | Fähigkeiten-Inventar veraltet: unsere SKILL.md-Abschnitte fehlten (176 statt 178) | Inventar neu erzeugt | 8e17446e3 |
| Server-Build | Abbruch durch Speichermangel (tsc 13,4 GB) | Nacheinander bauen, tsc einfädig (Anleitung) | |
| Verpacken Server | `server/ui-dist` fehlt | `prepare:<Eintrag>` für fehlende `files`-Einträge ausführen | bf628f2fe |
| Verpacken Server | `server/skills` fehlt; die Adapter claude-local und codex-local wären ohne Paperclip-Skill ausgeliefert worden | `prepare:skills` in Server und beiden Adaptern | 2e010ea90 |
| `npm pack` der Server-Kopie | `prepack` läuft außerhalb des Repos (`../scripts/...` fehlt) | Pack-Skripte aus der vorbereiteten Kopie entfernen | 3fabb1bed |
| `npm install` | `@paperclipai/plugin-sdk@0.3.1` gibt es nicht (Paket ist 1.0.0) | `workspace:`-Abhängigkeiten auf die echte Version setzen | 63e17f144 |

## Ergebnis

| Messgröße | Wert |
|---|---|
| Installation von `fix/runner-capabilities` (63e17f144) | erfolgreich, 735 s |
| `paperclipai --version` | `0.3.1 (managed git fix/runner-capabilities; payload …/63e17f144ba3)` |
| Skills im Server-Paket | identisch mit `skills/` im Repository |
| `paperclipai onboard --yes` | Server gesund, eingebettete Datenbank, alle Migrationen bis 0517 |
| Unsere Funktion im Paket | `/api/agent-avatar-styles` antwortet 200 (braucht `@dicebear/*`, kam mit dem alten Overlay nicht an) |
| Oberfläche | Einrichtung erscheint, keine Konsolenfehler |
| `paperclipai update --check` ohne neuen Stand | "already at 63e17f144ba3" |

Zwei Beobachtungen ohne Fehler im Paket:

- Als root installiert startet die eingebettete Datenbank nicht (`initdb` EACCES): Postgres läuft nicht als root und kommt nicht in den Installationsordner (Rechte 0700). Kollegen installieren als normaler Benutzer.
- Anfragen von einem anderen Linux-Benutzer als dem des Servers bekommen 403 "Board access required". Das ist Paperclips Schutz in `local_trusted`: Fremde Prozesse gelten als Agent. Browser und Kommandozeile als derselbe Benutzer bekommen 200.

## Aktualisieren und Zurückdrehen

Ein neuer Commit auf dem Zweig (7bf5c5538, diese Messung) war der "neue Stand". Server lief während des Updates weiter, als Benutzer `lab`.

| Schritt | Ergebnis |
|---|---|
| `paperclipai update --check` | "Git update available: 63e17f144ba3 → 7bf5c55385fd", Exit 10 |
| `paperclipai update --yes` | Sicherung `paperclip-…-163715.sql.gz` (98,9 KB), Bau, Umstellung; 741 s, Exit 0 |
| Neustart von Hand (`paperclipai run`) | gesund, `/api/companies` 200 |
| `paperclipai update --rollback --yes` | sofort zurück auf 63e17f144ba3, Hinweis "Database migrations are not reversed" |

Ohne eingerichteten Hintergrunddienst startet `update` den Server nicht neu; das macht man dann selbst. Mit `paperclipai service install` übernimmt `update` den Neustart und prüft die Gesundheit.

## Was ein Kollege braucht

Node 22 oder neuer, Rust mit cargo, rund 13 Minuten pro Installation oder Update, und Arbeitsspeicher: Mit den Einstellungen oben reichten 16 GB; ohne sie brach der Server-Build einmal ab. Installation als normaler Benutzer, nicht als root.
