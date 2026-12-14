# V4 Abnahme im Labor über alle Netzlagen

## Was

Matrix aus Netzlagen (beide erreichbar, nur A erreichbar, nur B erreichbar, beide zu über Vermittler) und Szenarien (`frage`, `chat`, `pingpong`, `pause`, Neustart einer Seite, Ausfall des Vermittlers). Je Zelle zweimal: angekommen, Antwort zurück, Zeiten, Hinweise.

## Wie prüfen

- Ergebnis in `webscale/docs/messungen/2026-12-14-verbund-*.md`.
- Ziel: jede Zelle kommt an; Zeiten im Bereich von heute direkt (Antwort unter 10 s mit Fake-Agenten); ein Ausfall zeigt einen klaren Hinweis statt Stille.
