# M8 Dashboard für jede Art von Arbeit

## Was
Vincent (2026-12-11): Ein festes, schönes Dashboard im Stil von Paperclip, das auch für Buchhaltung oder Social Media taugt, nicht nur für Software. Optional oben rechts Vorlagen für verschiedene Arbeitsweisen. Die von Agenten gebauten Dashboards werden geparkt: abgeschaltet hinter einem Schalter, nicht gelöscht, jederzeit zurückholbar.

## Was Paperclip schon hat
- Klassisches Dashboard `ui/src/pages/Dashboard.tsx`: aktive Agenten, vier Kennzahlen (Agenten, Aufgaben in Arbeit, Kosten im Monat, offene Freigaben), vier Diagramme über 14 Tage (Läufe, Priorität, Status, Erfolgsquote), letzte Aktivität, letzte Aufgaben. Die Begriffe und Diagramme sind auf Läufe zugeschnitten, nicht auf die Arbeit.
- Von Agenten gebaute Dashboards sind "Responsibilities" (`/responsibilities`, Tabellen `responsibilities`, `responsibility_areas`, Versionen in `responsibility_dashboard_versions`). Ein- und ausgeschaltet über den Instanz-Schalter `enableResponsibilities`; eingeschaltet ersetzt es das Dashboard als Startseite.
- Bausteine aus unseren Mods: Leitstand-Kacheln (M1), Wartegrund (M3), Ergebnis-Bilanz (K4), Kosten pro Karte (K6), Ergebnis-Karten (M5), Eingang (M7).
- Vorlagen für Dashboards gibt es nicht.

## Wie entwickeln
1. Abschnitte, die für jede Arbeit taugen, jeder eine eigene Komponente mit Test, nur vorhandene APIs:
   - Braucht dich: Zahl und die ersten Einträge aus dem Eingang (M7), ein Klick zur Entscheidung.
   - Läuft gerade: Agenten mit aktuellem Schritt (Live-Läufe, K2).
   - Fertig geworden: Ergebnisse der letzten 7 Tage aus der Ergebnis-Bilanz (K4) und den Ergebnis-Karten (M5), z. B. "3 Beiträge geplant, 2 Rechnungen, 1 Pull Request".
   - Hängt: wartende und blockierte Aufgaben mit Grund (M3).
   - Projekte: je Projekt der Fortschritt als Statusleiste in Board-Farben.
   - Kosten: heute und Monat, nach Agent.
2. Vorlagen oben rechts als Auswahl: "Überblick" (Standard), "Inhalte und Social Media", "Verwaltung und Buchhaltung", "Software". Eine Vorlage legt nur Reihenfolge und Sichtbarkeit der Abschnitte und die Wörter fest (z. B. "Beiträge" statt "Pull Requests"). Gespeichert pro Person im Browser, keine Schemaänderung. Reine Funktion `dashboardLayout(preset)` mit Test.
3. Agenten-Dashboards parken: Der Eintrag "Dashboard" zeigt immer das feste Dashboard. Ist `enableResponsibilities` an, steht "Agent dashboards" unter More. Daten und Versionen bleiben unangetastet. Das ist kein neuer Schalter, sondern der vorhandene, nur ohne die Übernahme der Startseite.
4. Stil nach DESIGN.md, nur Tokens, hell und dunkel, schmal einspaltig.

## Wie prüfen
- Labor: Szenario mit Social-Media-, Buchhaltungs- und Software-Aufgaben in allen Zuständen, Ergebnissen, Freigaben, Kosten.
- `webscale/lab/dashcheck.mjs`: Beantwortet das Dashboard ohne weiteren Klick die vier Fragen "Was braucht mich?", "Was läuft?", "Was ist fertig?", "Was hängt?" (je ja/nein gegen die API-Wahrheit), Zahlen stimmen mit der API überein, Anfragen und Ladezeit gegen das alte Dashboard, Konsolenfehler.
- Agenten-Dashboard: mit Schalter an bleibt es erreichbar und seine Daten unverändert (Zählung vorher und nachher).
- Screenshots je Vorlage, hell und dunkel, Desktop und schmal.
