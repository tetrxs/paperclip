# K3 Agentenfarben und Avatare

## Was
Jeder Agent hat eine feste Farbe, aus einer festen Palette, abgeleitet aus seiner ID, änderbar in den Agenteneinstellungen. Sein Bild ist das vorhandene `icon` oder seine Initialen in seiner Farbe. Farbe und Bild erscheinen überall gleich: Chat-Kopfzeilen, Werkzeugzeilen, Board-Karten, Lauflisten.

## Referenzen
- `packages/db/src/schema/agents.ts` (`icon`)
- vorhandene Agenten-Avatar-Komponente in `ui/src/components/` (suchen: `AgentAvatar`, `AgentIcon`)
- `DESIGN.md` (nur Tokens, Hell und Dunkel)

## Wie entwickeln
1. Test: gleiche ID ergibt gleiche Farbe, Palette hat in Hell und Dunkel ausreichenden Kontrast.
2. Palette als CSS-Variablen, eine Funktion `agentColor(agent)`.
3. Bestehende Avatar-Komponente erweitern, keine zweite bauen.
4. Optional: Farbwahl im Agentenformular, falls dafür kein Schema nötig ist (sonst Metadatenfeld).

## Wie prüfen
- Tests grün, Screenshots Chat und Board hell und dunkel mit drei Agenten.
