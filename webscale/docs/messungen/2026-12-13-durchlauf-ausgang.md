# Durchlauf: Ausgangsmessung vor Schritt 01

Stand: Arbeitszweig `webscale/2026.1207` (Commit `cb7cba9bd` plus Laborskripte `dd83b8866`, `4c106d9b2`), Labor `lab` auf Port 3199, Fake-Agent `webscale/lab/fake-claude.mjs`.

Aufruf (zweimal):

```
labrun webscale/lab/durchlauf.mjs --label vorher1
labrun webscale/lab/durchlauf.mjs --label vorher2
```

Standardwerte: Eingriff nach 90 s ununterbrochener Totzeit, höchstens 8 Eingriffe je Fall, Abbruch nach 900 s. Ergebnisse: `$LAB_HOME/results/durchlauf-vorher1-*.json`, `durchlauf-vorher2-*.json`.

## Summen

| Größe | vorher1 | vorher2 |
|---|---|---|
| Totzeit (Minuten) | 13,6 | 13,6 |
| Eingriffe von außen | 9 | 9 |
| Fälle erledigt | 7 von 7, alle außer `kette` erst nach Eingriff | 7 von 7, ebenso |
| verlorene Erwähnungen | 4 von 6 | 4 von 6 |
| Selbstblockaden | 3 | 3 |
| Abbrüche durch Neuzuweisung | 0 | 0 |
| Erwähnungsläufe mit `issueId` | 0 von 2 | 0 von 2 |
| Dauer | etwa 638 s | etwa 640 s |

Streuung: keine nennenswerte. Beide Läufe liefern dieselben Zahlen, weil der Fake-Agent fest geskriptet ist und die Eingriffsfrist den Takt vorgibt.

## Je Fall (vorher1, vorher2 gleich bis auf eine Sekunde)

| Fall | Totzeit (s) | Eingriffe | Selbstblockaden | Was geschah |
|---|---|---|---|---|
| kette | 0 bis 1 | 0 | 0 | läuft durch; Paperclip weckt B und C über `issue_blockers_resolved` |
| erwaehnung | 361 | 4 | 0 | zweite Erwähnung fällt in die Sperre von 10 Minuten und wird verworfen; Emil antwortet erst nach der Sperre auf einen Eingriff |
| karte | 90 | 1 | 0 | Fragekarte ohne Adressat, niemand wird geweckt |
| mensch | 90 | 1 | 1 | Sara blockiert sich selbst statt einen Menschen zu nennen |
| verbindung | 90 | 1 | 1 | 422, Mia blockiert sich selbst |
| backlog | 90 | 1 | 0 | Backlog mit Blocker wird nie zu `todo` |
| selbstblock | 92 | 1 | 1 | blockiert mit sich selbst als Zuständige, niemand kommt |
| langjob | nicht im Szenario | | | folgt mit Schritt 08 |

## Erhebung der verlorenen Erwähnungen

Die erste Fassung des Skripts zählte eine Erwähnung als zugestellt, sobald der Erwähnte irgendeinen Lauf hatte. Das war zu großzügig (Ergebnis 0). Seit `4c106d9b2` gilt: zugestellt nur mit einer Zeile `mention_deliveries` im Status `delivered` (ab Schritt 01) oder, vorher, mit einem Erwähnungslauf des Erwähnten innerhalb von 120 s, dessen Prompt die Aufgabe nennt. Mit dieser Regel nachgezählt: 4 von 6 verloren in beiden Läufen (LAB-16 und LAB-26, je zwei).

## Beobachtung aus einem Probelauf

Mit Eingriff nach 30 s eskalierte `erwaehnung` zusätzlich über die Reparatur der Zuständigkeit bis zum Board ("Paperclip exhausted the bounded original-owner disposition repair"), obwohl nur eine Erwähnung fehlte. Das zeigt, dass Stillstand heute über Zeit erkannt und über Eskalation gelöst wird, nicht an der Stelle, an der er entsteht.
