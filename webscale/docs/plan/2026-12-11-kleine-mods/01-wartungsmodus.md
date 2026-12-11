# K1 Wartungsmodus

> **Erledigt 2026-12-11.** Paperclip hatte den Mechanismus schon (`/api/instance/task-drain`, neue Läufe warten, laufende enden). Gebaut wurden Schalter in den Instanz-Einstellungen und Banner (`ui/src/components/maintenance/`). Der Drain lebt im Speicher: ein Neustart beendet ihn. Ausbau zum echten Einfrieren: G1 in `../../ideen.md`.

## Was
Ein Schalter pro Paperclip-Instanz: "Nach laufenden Läufen anhalten". Solange er an ist, startet kein neuer Lauf. Weckrufe werden nicht verworfen, sondern warten. Laufende Läufe enden normal. Ein Banner zeigt "Wartungsmodus: noch N Läufe aktiv" und danach "Bereit, nichts läuft". Ausschalten gibt die wartenden Weckrufe frei. Dazu ein Befehl für Skripte, damit `einspielen.sh` den Modus setzen, warten und wieder lösen kann.

## Referenzen
- `server/src/routes/agents.ts` (`/agents/:id/pause` bricht Läufe ab, Gegenbeispiel)
- `server/src/modules/execution-admission/`, `server/src/modules/run-dispatch/`, `server/src/modules/wake-queue/`: wo Läufe zugelassen werden
- `packages/db/src/schema/instance_settings.ts`: Ablage des Schalters (keine Migration, falls JSON-Feld vorhanden)
- Paperclip `rules/*.mdc` zu Modulen und Routen

## Wie entwickeln
1. Test: Mit Wartungsmodus wird ein Weckruf angenommen, aber kein Lauf gestartet. Ein laufender Lauf läuft weiter.
2. Prüfung an der Zulassungsstelle für Läufe, nicht an jedem Aufrufer.
3. Route `GET/POST /api/instance/maintenance` (nur Instanz-Admin, Activity-Log), Banner im Layout.
4. `einspielen.sh` erweitern: Modus an, warten bis 0, tauschen, neu starten, Modus aus.

## Wie prüfen
- Unit- und Routentests grün.
- Labor: Lauf starten, Modus an, zweiter Weckruf wartet, erster endet, Banner zeigt "Bereit", Modus aus, zweiter Lauf startet.
- Neustart bei aktivem Modus: Modus bleibt an (gespeichert), nichts geht verloren.
