# Betrieb: bauen, einspielen, zurückdrehen

**Umstieg einer laufenden Instanz** auf unsere Version: [UMSTIEG.md](UMSTIEG.md). **Ganze Releases** installieren und aktualisieren wir über Paperclips eigene Git-Installation, siehe [RELEASE.md](RELEASE.md). Das Overlay unten bleibt für kleine Korrekturen auf einer npm-Installation.

Für eine Paperclip-Installation per npm (`~/.paperclip/cli/installs/npm/<version>`), Version wie in `../BASE_VERSION`.

## Ablauf

1. **Bauen** (auf dem Server oder anderswo):
   ```bash
   git clone --branch webscale/2026.1207 https://github.com/tetrxs/paperclip.git src
   sh src/webscale/ops/build.sh src /root/paperclip-build
   ```
   Ergebnis: `server-dist/` (nur von uns geänderte und neue Server-Dateien), `ui-dist/`, `server-files.txt`, `COMMIT`.
2. **Wartungsmodus an:** Instanz-Einstellungen, "Maintenance mode", Start. Warten, bis das Banner "nothing is running" zeigt.
3. **Einspielen** (als root):
   ```bash
   sh src/webscale/ops/deploy.sh /root/paperclip-build
   ```
   Bricht ab, solange Läufe aktiv sind. Sichert vorher alles unter `/root/paperclip-deploys/<zeit>/` und startet Paperclip neu. Ab dem Stand mit G1 Stufe A bleibt der Wartungsmodus über den Neustart an (gespeichert in `task-drain.json` im Instanzordner). Erst wenn das Prüfen in Schritt 4 passt, im Banner "End maintenance mode" klicken; dann starten die wartenden Läufe. Vor diesem Stand beendet der Neustart den Wartungsmodus sofort.
4. **Prüfen:** `curl -s localhost:3100/api/health`, eine Aufgabe öffnen, Tasks-Seite. Danach den Wartungsmodus beenden.
5. **Zurückdrehen**, falls nötig:
   ```bash
   sh src/webscale/ops/rollback.sh /root/paperclip-deploys/<zeit>
   ```

## Einstellungen per Umgebungsvariable

| Variable | Standard |
|---|---|
| `PAPERCLIP_INSTALL_DIR` | `/home/agent/.paperclip/cli/installs/npm/2026.1207.0` |
| `PAPERCLIP_USER` | `agent` |
| `PAPERCLIP_SERVICE` | `paperclip` (systemd) |
| `PAPERCLIP_RESTART_CMD` | leer, sonst statt `systemctl restart` |
| `BACKUP_ROOT` | `/root/paperclip-deploys` |
| `PAPERCLIP_DATABASE_URL` | eingebettete Datenbank auf Port 54329 |

## Hilfen

- `node active-runs.mjs` zählt laufende Läufe, `--list` zeigt sie (nur lesend).
- `node snapshot.mjs > vorher.json`, später `node snapshot.mjs --compare vorher.json`: zählt nur lesend alle Tabellen und Aufgaben pro Status und meldet, ob etwas fehlt.

## Links in Benachrichtigungen

Discord-DMs (K7, G2) enthalten nur dann einen Link zur Aufgabe, wenn Paperclip seine öffentliche Adresse kennt: `auth.publicBaseUrl` in der Instanz-Konfiguration oder die Umgebungsvariable `PAPERCLIP_PUBLIC_URL`. Mit Anmeldung über das Netz ist sie meist schon gesetzt, weil der Login sie braucht. Prüfen beim nächsten gemeinsamen Einspielen: eine Benachrichtigung auslösen und schauen, ob die letzte Zeile ein Link ist. Fehlt er, die Adresse setzen und neu starten.
