# Releases: installieren und aktualisieren aus unserem Repository

Paperclips eigene Kommandozeile kann seit der Basisversion direkt aus einem GitHub-Repository installieren und aktualisieren. Wir nutzen das, statt eigene Pakete zu veröffentlichen. Wer so installiert, bekommt unsere Änderungen und holt spätere Releases mit einem Befehl.

## Wie es zusammenhängt

- Gearbeitet wird auf `webscale/2026.1207`.
- Ein Release ist ein Stand dieses Zweigs, den wir freigeben. `release.sh` setzt dafür ein Tag `webscale-JJJJ.MM.TT` und schiebt den Zweig `webscale/stable` auf denselben Commit. `webscale/stable` wird nur vorwärts bewegt, nie umgeschrieben.
- Installationen folgen `webscale/stable`. `paperclipai update` fragt GitHub nach dem aktuellen Commit dieses Zweigs, baut ihn und stellt um. Gibt es nichts Neues, passiert nichts.
- Ein Tag oder eine Commit-Nummer als `--ref` friert die Installation ein: `update` findet dann nie etwas Neues. Für Kollegen deshalb immer `webscale/stable`.

Was `paperclipai install --repo ... --ref ...` tut: Quellcode des Commits von GitHub laden, mit pnpm bauen, die Pakete in `~/.paperclip/cli/installs/git/<commit>` installieren und `~/.paperclip/cli/current` darauf zeigen lassen. Die Daten der Instanz (`~/.paperclip/instances/...`) bleiben davon getrennt.

## Für Kollegen: erste Installation

Voraussetzungen: Linux oder macOS, Node 22 oder neuer (mit `corepack`, ist bei Node dabei), `npm`, `curl`, `tar` und Rust mit `cargo` (über [rustup](https://rustup.rs), einmalig `curl https://sh.rustup.rs -sSf | sh`). Rust braucht der Bau von Paperclips Runner; Paperclips eigene Anleitung erwähnt das nicht. Das Bauen dauert einige Minuten und braucht viel Arbeitsspeicher: Auf unserem Testrechner mit 16 GB brach der Server-Build ab, solange daneben zwei Paperclip-Labore liefen; allein lief er durch. Auf einem kleineren Rechner vorher Swap einrichten.

Bei wenig Arbeitsspeicher baut man nacheinander statt parallel, das dauert länger, bricht aber nicht ab:

```bash
export npm_config_workspace_concurrency=1 CARGO_BUILD_JOBS=2 PAPERCLIP_TYPECHECK_LOW_MEMORY=1
```

Der Installationsbefehl übernimmt diese Einstellungen aus der Shell, also davor in derselben Shell setzen. Sie gelten genauso für `paperclipai update`.

Als normaler Benutzer installieren, nicht als root: Die eingebettete Datenbank startet unter root nicht. Eine Installation oder ein Update dauert auf unserem Testrechner rund 13 Minuten. Getestet am 2026-12-12, siehe `webscale/docs/messungen/2026-12-12-git-installation.md`.

```bash
npx paperclipai@latest install --repo tetrxs/paperclip --ref webscale/stable --yes
```

`--yes` bestätigt, dass Code aus dem Repository gebaut und ausgeführt wird. Danach steht `paperclipai` im Pfad (neue Shell öffnen).

```bash
paperclipai onboard
paperclipai service install --enable-linger
```

`onboard` legt die Instanz an. `service install` richtet Paperclip als Hintergrunddienst ein (unter Linux ein systemd-Benutzerdienst), `--enable-linger` lässt ihn auch ohne angemeldete Sitzung laufen.

Hat jemand Paperclip schon per npm installiert, reicht derselbe `install`-Befehl. Er stellt nur die Programmdateien um, die Instanz bleibt. Vorher den Wartungsmodus einschalten (siehe unten) und danach `paperclipai service restart --wait`.

## Aktualisieren

1. **Wartungsmodus an:** Instanz-Einstellungen, "Maintenance mode", Start. Warten, bis das Banner "nothing is running" zeigt. Laufende Agenten werden an einer sicheren Stelle angehalten und machen danach weiter (G1).
2. **Nachsehen, ob es etwas gibt:**
   ```bash
   paperclipai update --check
   ```
3. **Aktualisieren:**
   ```bash
   paperclipai update --yes
   ```
   Das sichert zuerst die Datenbank (`db:backup`), baut den neuen Stand, stellt um, startet den Dienst neu und wartet, bis er gesund antwortet. Antwortet er nicht, stellt `update` selbst auf den vorigen Stand zurück.
   Ohne `--yes` bricht `update` bei einer Git-Installation ab, weil es die Bestätigung für die Build-Skripte braucht. Auf Vincents Server (6 Kerne, 23 GB, Spareinstellungen von oben) dauerte der Bau am 2026-12-15 rund 32 Minuten; frei blieben mindestens 17 GB.
   Ein selbst angelegter systemd-Dienst (nicht aus `paperclipai service install`) wird nicht neu gestartet: danach als root `systemctl restart paperclip` und im Log (`journalctl -u paperclip`) nachsehen, ob die Migrationen eingespielt sind.
   Läuft Paperclip nicht als Dienst (`service install`), startet `update` nichts neu: dann Paperclip selbst beenden und mit `paperclipai run` neu starten.
4. **Prüfen:** eine Aufgabe öffnen, Tasks-Seite, eine Agenten-Seite. Dann im Banner "End maintenance mode".

Der Wartungsmodus übersteht den Neustart (gespeichert in `task-drain.json` im Instanzordner). Es startet also nichts, bevor jemand ihn beendet.

## Zurückdrehen

```bash
paperclipai update --rollback
```

Stellt die Programmdateien auf den vorigen Stand zurück und startet neu. **Datenbank-Migrationen werden dabei nicht zurückgedreht.** Hat ein Release das Schema geändert (steht dann in den Release-Notizen), gehört zum Zurückdrehen auch das Wiederherstellen der Sicherung aus Schritt 3. Die Sicherungen liegen unter `~/.paperclip/instances/<id>/data/backups/`. Das Wiederherstellen machen wir gemeinsam und nicht nebenbei.

## Für uns: ein Release machen

1. Alles, was rein soll, ist in `webscale/2026.1207` gemergt und gepusht; Tests und Labormessungen sind grün.
2. In `CHANGES.md` steht, was neu ist; Schemaänderungen sind markiert.
3. Im Checkout von `webscale/2026.1207`, sauber und auf dem Stand von GitHub:
   ```bash
   sh webscale/ops/release.sh --dry-run
   sh webscale/ops/release.sh
   ```
   Das Skript bricht ab, wenn der Arbeitsbaum nicht sauber ist, wenn HEAD nicht dem Zweig auf GitHub entspricht, wenn `webscale/stable` schon auf diesem Commit steht oder wenn `webscale/stable` sich nicht vorwärts bewegen ließe. Es pusht nie mit Gewalt.
4. Kollegen Bescheid geben: Release-Tag, was neu ist, ob ein Schemawechsel dabei ist.

## Und das bisherige Einspielen (`build.sh`, `deploy.sh`)?

Das Overlay in diesem Ordner tauscht auf einer npm-Installation nur geänderte Serverdateien und die UI aus. Für einzelne kleine Korrekturen geht das weiter. Für ganze Releases reicht es nicht mehr: neue Abhängigkeiten (`@dicebear/*`, `sharp`), Änderungen in `packages/shared`, `packages/db` (Migrationen) und im Claude-Adapter kommen damit nicht an. Für Releases gilt deshalb der Weg oben. Den Umstieg auf Vincents Server machen wir gemeinsam im Wartungsmodus.
