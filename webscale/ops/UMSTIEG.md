# Umstieg einer laufenden Instanz auf unsere Version

Für eine Paperclip-Instanz, die schon läuft (per npm installiert, Version 2026.1207.0) und auf unsere Version aus `tetrxs/paperclip` wechseln soll. Aufgaben, Backlog, Agenten und Verlauf bleiben: Ausgetauscht werden nur die Programmdateien, die Datenbank bleibt dieselbe. Danach kommen Updates mit `paperclipai update`, siehe [RELEASE.md](RELEASE.md).

Dauer: etwa 30 Minuten, davon rund 15 Bauen bei laufendem Betrieb und wenige Minuten Stillstand.

## Was mit der Datenbank passiert

Unsere Version bringt die Migrationen 0514 bis 0520 mit. Sie legen nur neue Tabellen an (Benachrichtigungs-Einstellungen, Discord-Nachrichten, Verbund, gemeinsame Learnings, Zustellung von Erwähnungen, Hintergrundjobs, Störungen von Apps) samt Indizes. Ihre Fremdschlüssel löschen mit (`cascade`) oder leeren das Feld (`set null`), wenn die alte Version eine Aufgabe, einen Agenten oder eine Firma löscht. Keine vorhandene Tabelle und keine Zeile wird geändert oder gelöscht. Die alte Version ignoriert die neuen Tabellen, ein Zurückwechseln geht also ohne Wiederherstellen der Sicherung.

Der Server spielt die Migrationen beim ersten Start selbst ein, wenn er ohne Terminal läuft (systemd). Steht in der Dienst-Datei `PAPERCLIP_MIGRATION_PROMPT=never`, verweigert er den Start; dann diese Zeile entfernen.

## Hürden, die wir beim Test getroffen haben

1. **Rust fehlt:** Der Bau braucht `cargo`. Paperclips eigene Anleitung sagt das nicht.
2. **Speicher:** Der Server-Build brauchte einmal 13,4 GB und brach ab. Mit `npm_config_workspace_concurrency=1 CARGO_BUILD_JOBS=2 PAPERCLIP_TYPECHECK_LOW_MEMORY=1` reichten 16 GB. Mit weniger vorher Swap einrichten.
3. **Nicht als root:** Unter root startet die eingebettete Datenbank nicht. Installieren als der Benutzer, unter dem Paperclip läuft (bei uns `agent`).
4. **Fremder Linux-Benutzer bekommt 403:** In `local_trusted` gelten Anfragen von einem anderen Benutzer als dem des Servers als Agent ("Board access required"). Prüfbefehle mit `curl` deshalb als derselbe Benutzer. `/api/health` geht immer.
5. **Paperclips Installer war kaputt** für Installationen aus einem Repository (fehlende UI-Dateien, fehlende Skills, falsche Paketversion). In unserem Repository ist das behoben (2026-12-12). Wer von Paperclips Original installiert, trifft die Fehler noch.
6. **Dienst zeigt auf den alten Ordner:** Ein selbst angelegter systemd-Dienst startet oft fest `…/cli/installs/npm/2026.1207.0/…`. Dann läuft nach dem Neustart weiter die alte Version. Die Dienst-Datei muss auf `~/.paperclip/cli/current` oder den Befehl `paperclipai` zeigen.
7. **Wartungsmodus und Neustart:** Die alte Version vergisst den Wartungsmodus beim Neustart. Nach dem Umstieg starten wartende Aufgaben also sofort. Ab unserer Version bleibt er über Neustarts erhalten.

## Ablauf

Alle Befehle als der Paperclip-Benutzer (hier `agent`), außer wo `root` steht. `webscale/ops/` liegt nach Schritt 0 unter `~/paperclip-src/webscale/ops/`.

### 0. Nachsehen (nur lesend)

```bash
free -g; nproc; df -h ~; node -v; cargo -V
paperclipai --version
git clone --depth 1 --branch webscale/2026.1207 https://github.com/tetrxs/paperclip.git ~/paperclip-src
node ~/paperclip-src/webscale/ops/active-runs.mjs --list
```
Als root: `systemctl cat paperclip` und die `ExecStart`-Zeile notieren (Hürde 6).

### 1. Bestand festhalten

```bash
paperclipai db:backup
node ~/paperclip-src/webscale/ops/snapshot.mjs > ~/vor-umstieg.json
```
`snapshot.mjs` zählt nur lesend die Zeilen aller Tabellen und die Aufgaben pro Status. Die Sicherung landet unter `~/.paperclip/instances/<id>/data/backups/`.

### 2. Rust und Bau (Server läuft weiter)

```bash
curl https://sh.rustup.rs -sSf | sh -s -- -y
. ~/.cargo/env
export npm_config_workspace_concurrency=1 CARGO_BUILD_JOBS=2 PAPERCLIP_TYPECHECK_LOW_MEMORY=1
npx paperclipai@latest install --repo tetrxs/paperclip --ref webscale/stable --yes
paperclipai --version
```
Die letzte Zeile muss `managed git webscale/stable` zeigen. Der laufende Server merkt davon nichts, bis er neu startet.

### 3. Anhalten

Instanz-Einstellungen, "Maintenance mode", Start. Warten, bis das Banner "nothing is running" zeigt, oder `node ~/paperclip-src/webscale/ops/active-runs.mjs` meldet `0`. Dann gleich danach die Zählung wiederholen, sie ist der Vergleichsstand:

```bash
node ~/paperclip-src/webscale/ops/snapshot.mjs > ~/vor-umstieg.json
```

### 4. Umstellen (root)

Zeigt `ExecStart` auf den alten npm-Ordner, in der Dienst-Datei auf den neuen Stand ändern (`systemctl edit --full paperclip`), etwa `ExecStart=/home/agent/.local/bin/paperclipai run`. Dann:

```bash
systemctl daemon-reload
systemctl restart paperclip
curl -s localhost:3100/api/health
```

### 5. Prüfen

```bash
node ~/paperclip-src/webscale/ops/snapshot.mjs --compare ~/vor-umstieg.json
```
Erwartet: `RESULT: nothing lost`, die neuen Tabellen als `new table`, die Aufgaben pro Status unverändert. Dann im Browser eine Aufgabe öffnen, Tasks-Seite, eine Agenten-Seite. Passt alles: Wartungsmodus beenden, die Arbeit geht weiter.

### Zurück, falls etwas nicht passt

```bash
paperclipai update --rollback
```
oder die alte `ExecStart`-Zeile wiederherstellen, dann `systemctl daemon-reload && systemctl restart paperclip`. Die neuen Tabellen bleiben liegen und stören die alte Version nicht. Die Sicherung aus Schritt 1 brauchen wir nur, wenn `--compare` Verluste meldet; das Wiederherstellen machen wir gemeinsam.

## Später: Updates

Wartungsmodus an, dann `paperclipai update --yes` (sichert, baut, stellt um; mit dem Dienst aus `paperclipai service install` auch Neustart und Gesundheitsprüfung), prüfen, Wartungsmodus aus. Einzelheiten in [RELEASE.md](RELEASE.md).
