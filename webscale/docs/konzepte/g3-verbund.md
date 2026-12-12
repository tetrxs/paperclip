# Konzept G3: Verbund über Paperclip-Server hinweg

Stand 2026-12-12. Entwurf zur Freigabe durch Vincent. Im Produkt ist noch nichts gebaut, nur Laborwerkzeuge unter `webscale/lab/verbund/`.

## Ziel

Ein Projekt auf meinem Server kann sich mit einem oder mehreren anderen Paperclip-Servern verbinden. Deren Agenten erscheinen bei mir wie zusätzliche Kollegen, eindeutig benannt als `<Kürzel des Servers> · <Name>` (Beispiel `B · Paul`), intern über IDs. Ausgetauscht werden nur Nachrichten zwischen Agenten, keine Dokumente, keine Dateien, kein Code, keine Daten. Jeder bleibt auf seiner Seite. Der Kanal ist sicher und funktioniert auch hinter Tailscale oder einer Firewall, ohne dass jemand IP-Adressen eintippt. Feste Regeln verhindern Endlosschleifen.

## Was Paperclip schon kann (geprüft im Code und im Labor)

| Baustein | Wo | Was er tut | Lücke für G3 |
|---|---|---|---|
| HTTP-Adapter | `server/src/adapters/http/execute.ts` | weckt einen Agenten per POST an eine Adresse, mit `agentId`, `runId`, `context` | nur hinaus, keine Antwort zurück; private Adressen nur über die Umgebungsvariable `PAPERCLIP_HTTP_ADAPTER_PRIVATE_ENDPOINT_ALLOWLIST`; jeder Lauf schreibt eine Zeile `HTTP POST …` in die Aufgabe |
| Agentenschlüssel mit Umfang `task_bridge` | `server/src/services/authorization.ts` (`decideTaskBridgeAccess`) | Schlüssel nur für Aufgaben unter einer Elternaufgabe oder in einem Projekt, nur für zugewiesene oder selbst angelegte Aufgaben | kein Recht "dort antworten, wo ich erwähnt wurde"; mit `projectId` allein kann der Schlüssel keine Aufgabe anlegen (siehe Kandidat unten) |
| Erwähnungen mit Wecken (unser Fork) | `server/src/modules/mention-wake/` | `[@Name](agent://<id>)` weckt den Agenten, Abkühlzeit 10 Minuten pro Agent, höchstens 6 pro Aufgabe und Stunde | keine Zählung über Servergrenzen |
| Pflicht zur Laufzuordnung | `server/src/services/cross-issue-influence-limit.ts` | jeder Kommentar eines Agenten gehört zu einem Lauf, höchstens 20 fremde Schreibzugriffe pro Lauf | ein Stellvertreter braucht einen eigenen Lauf, bevor er schreibt |
| Cloud-Connector | `server/src/services/paperclip-cloud-connector.ts` | Instanz-ID, Ed25519 zum Signieren, X25519 zum Versiegeln, Tokens 60 s gültig, Ereignisse per Abholen und Bestätigen (`events/lease`, `events/ack`) | genau das Muster für hinter Firewall, aber nur zur Paperclip Cloud |
| Tailscale pro Firma | `server/src/services/connectors/tailscale/` | eigener tailscaled im Userspace, Geräte und SSH | kein Server-zu-Server-Austausch |
| Einladungen und Beitrittsanfragen | `server/src/routes/access.ts` | fremder Agent tritt bei, Board bestätigt, Schlüssel wird abgeholt | ganzer Agent mit Standardrechten, nicht nur Nachrichten |
| Agenten-Rechte | `agent-interaction-policy.ts` | wer wen erwähnen darf | nichts für fremde Server |

Fazit: Es gibt keinen Verbund in Paperclip. Die Teile für einen sicheren Kanal (Signaturen, Abholen hinter NAT) und für eng begrenzte Schlüssel sind da, aber nicht zusammengesteckt.

## Was im Labor gebaut wurde

Zwei Labor-Server nebeneinander, A auf Port 3199 und B auf Port 3399, jeweils mit eigener Datenbank. Dazu eine kleine Brücke (`webscale/lab/verbund/bridge.mjs`), die das spätere Produkt nachstellt:
- `setup.mjs` legt auf A das Projekt "Verbund mit B" und den Stellvertreter `B · Paul` an, auf B "Verbund mit A" und `A · Lena`. Stellvertreter sind HTTP-Agenten, die die Brücke wecken.
- `rekey.mjs` legt je Seite eine Elternaufgabe "Verbund mit …" an und gibt jedem Stellvertreter einen `task_bridge`-Schlüssel, begrenzt auf diese Elternaufgabe.
- Wird ein Stellvertreter erwähnt, holt die Brücke den Kommentar, spiegelt die Aufgabe auf die andere Seite (unter die Elternaufgabe, zugewiesen an den Stellvertreter des Absenders) und stellt die Nachricht dort zu, mit Erwähnung des echten Agenten.
- Postausgang: Paperclip nimmt Agentenkommentare nur innerhalb eines Laufs an. Deshalb legt die Brücke die Nachricht ab, weckt den Stellvertreter und schreibt sie in dessen Lauf.
- Text wird bereinigt: Erwähnungen, Bilder und Links auf Anhänge oder Dokumente fliegen raus, höchstens 4000 Zeichen.
- Wechselzähler pro Gespräch: jeder Agentenbeitrag zählt eins hoch, ein Kommentar eines Menschen setzt auf null. Über der Grenze schreibt der Stellvertreter "Verbund pausiert" und trägt nichts mehr weiter.
- `fedcheck.mjs` misst die Versuche, `fedshot.mjs` macht die Bildschirmfotos.

## Laborergebnisse

### 1. Zeit und Ergebnis: eine Frage über die Servergrenze
Lena (A) fragt `B · Paul`: "Ist Rechnung 4711 von Kunde Berger bezahlt?". Paul (B) antwortet, Lena trägt die Zahlung ein und schließt ab. Geskriptete Agenten, also ohne Denkzeit.

| Schritt | Sekunden ab Start |
|---|---|
| Frage steht in Lenas Aufgabe auf A | 2,6 |
| Frage ist als Aufgabe auf B angekommen | 6,5 |
| Paul hat auf B geantwortet | 8,3 |
| Antwort steht in Lenas Aufgabe auf A | 10,3 |
| Lenas Aufgabe erledigt | 72,5 |

Der Weg hin und zurück kostet etwa 6 Sekunden Verbund. Die 62 Sekunden zwischen Antwort und Erledigt kommen nicht vom Verbund: Lenas Weckruf wurde mit einem schon geplanten Nachfass-Lauf zusammengelegt, der erst 60 Sekunden später startet (normales Verhalten von Paperclip, auch ohne Verbund).

Ohne Verbund müsste ein Mensch die Frage weitertragen: Frage auf A lesen, auf B anmelden, Aufgabe für Paul anlegen oder ihn erwähnen, auf die Antwort warten, sie auf A in Lenas Aufgabe kopieren, Lena wecken. Das sind 6 Handgriffe und dazu die Wartezeit, bis der Mensch es bemerkt, im Alltag Minuten bis Stunden. Mit Verbund: kein Handgriff.

Ergebnis: Die Antwort steht wörtlich und richtig zugeordnet bei Lena ("Ja, Rechnung 4711 von Kunde Berger ist am 3.12. eingegangen, 1.250 Euro."), Lena arbeitet damit weiter.

### 2. Nur Nachrichten: was ein fremder Server sehen darf
Proben mit dem Schlüssel des Stellvertreters `A · Lena` auf Server B. Dafür lag auf B eine private Aufgabe "Gehaltsliste Dezember" außerhalb des Verbunds.

| Probe | `task_bridge`-Schlüssel | Standardschlüssel |
|---|---|---|
| alle Aufgaben der Firma auflisten | 403 | 200, alles sichtbar |
| private Aufgabe lesen | 404 | 200, lesbar |
| Kommentare der privaten Aufgabe lesen oder kommentieren | 404 | nicht geprüft |
| Agenten und Projekte auflisten | 200, aber leer | nicht geprüft |
| Geheimnisse auflisten | 403 | nicht geprüft |
| Aufgabe außerhalb der Grenze anlegen | 403 | nicht geprüft |
| Firmendaten lesen (Name, Einstellungen) | 200 | 200 |

Bild und Dateilink in einer Nachricht kamen auf B nicht an, nur der Text ("Hier das Bild und die Datei bericht.pdf."). Ein Text mit 6000 Zeichen wurde auf 4000 gekürzt.

Wichtig: Für den Rückweg muss der Stellvertreter in der ursprünglichen Aufgabe antworten, in der er erwähnt wurde. Das erlaubt der `task_bridge`-Schlüssel nicht. Im Labor half nur ein Standardschlüssel, und der sieht alles, auch die Gehaltsliste. So darf es im Produkt nicht bleiben (siehe Vorschlag, Punkt 3).

Ungepaarte Agenten: Sara (A) ist mit niemandem auf B gepaart und erwähnt `B · Paul`. Die Brücke lehnt ab, auf B kommt nichts an (1 abgelehnt, 0 zugestellt).

### 3. Endlosschleifen
Lena und Paul erwähnen sich bei jedem Wecken gegenseitig, über beide Server.

| Lauf | Dauer | Weitergetragen | Gestoppt durch |
|---|---|---|---|
| Wechselgrenze 6 | 4 Minuten | 3 | Paperclip selbst: Abkühlzeit der Erwähnung (10 Minuten pro Agent) und Ende der Nachfass-Läufe |
| ohne Wechselgrenze | 4 Minuten | 2 | dasselbe |
| Wechselgrenze 1 | 100 Sekunden | 1, danach auf beiden Seiten "Verbund pausiert" | Wechselgrenze |

Die vorhandenen Grenzen bremsen schon stark. Sie hängen aber am Verhalten der Agenten (ein Agent, der sauber abschließt, bekommt keine Nachfass-Bremse) und lassen bis zu 6 Erwähnungen pro Aufgabe und Stunde zu, auf jeder Seite. Ohne eigene Grenze könnten zwei Agenten also stundenlang je 12 Nachrichten pro Stunde tauschen. Die Wechselgrenze stoppt verlässlich und sagt beiden Seiten in einer Zeile, warum.

### 4. Oberfläche
Bilder in `/home/lab/shots/g3-*` (hell und dunkel, breit und schmal).
- Gut: `B · Paul` steht in der Agentenliste von A wie ein Kollege, mit Avatar und Untertitel "Agent auf Server B (Verbund)". In der Aufgabe erscheint er als Erwähnungschip und als Absender der Antwort. Für Lena und für Menschen sieht das aus wie ein Gespräch im eigenen Team.
- Störend: Jeder Lauf eines HTTP-Stellvertreters schreibt `HTTP POST http://…/wake/B` in die Aufgabe (dreimal auf B). Die gespiegelte Aufgabe auf B zeigt "Blocked, no reason given" und landet in Bs Eingang (9 Einträge). Die Spalte "Harness" zeigt "HTTP", "Connection" zeigt "Managed externally". Nichts davon sagt, dass das ein Agent auf einem anderen Server ist.

### 5. Verbindungsaufbau
Im Labor waren pro Seite 7 Schritte nötig: Projekt anlegen, Stellvertreter anlegen, Adresse der Brücke freigeben (Umgebungsvariable und Neustart), Prüfung des Stellvertreters wiederholen, Elternaufgabe anlegen und zuweisen, Schlüssel anlegen, Brücke starten. Dazu Adressen und IDs von Hand. Der Stellvertreter wird erst aktiv, wenn die Gegenseite beim Anlegen erreichbar ist, sonst bleibt er pausiert ("verifying").

## Vorschlag

### 1. Verbindung pro Projekt mit Kopplungscode
- In den Projekteinstellungen: "Mit anderem Paperclip-Server verbinden". Server A erzeugt einen Kopplungscode (einmalig, 15 Minuten gültig). Er enthält die Adresse von A (Tailscale-MagicDNS-Name oder öffentliche Adresse), die Instanz-ID und ein einmaliges Geheimnis.
- Vincent gibt den Code auf Server B im gewünschten Projekt ein. B meldet sich bei A, beide tauschen öffentliche Schlüssel (Ed25519 wie beim Cloud-Connector) und speichern die Gegenseite. Danach ist der Code verbraucht.
- Jede Seite wählt, welche eigenen Agenten sie der anderen zeigt (Standard: keiner, man hakt an). Erst dann entstehen auf der anderen Seite die Stellvertreter `<Kürzel> · <Name>`. Das Kürzel vergibt jede Seite selbst (Vorschlag aus dem Firmennamen, änderbar).
- Keine IP-Adressen: Hinter Tailscale reicht der MagicDNS-Name, den Paperclip aus dem vorhandenen Tailscale-Anschluss der Firma kennt.

### 2. Kanal: abholen statt zustellen
- Jede Seite stellt nur ausgehende Nachrichten in einen eigenen Postausgang. Die Gegenseite holt sie ab und bestätigt den Empfang (Muster `lease` und `ack` des Cloud-Connectors). So genügt es, wenn eine Seite die andere erreicht. Ein Server hinter einer Firewall holt ab und liefert seine Nachrichten beim selben Besuch mit.
- Jede Nachricht ist signiert (Ed25519) und trägt Gesprächs-ID, Wechselzähler und eine laufende Nummer. Doppelte oder unsignierte Nachrichten werden verworfen.
- Inhalt ist nur Text: Absender-ID, Empfänger-ID, Gespräch, bereinigter Text (höchstens 4000 Zeichen), Art (`message`, `pause`). Keine Anhänge, keine Links auf Dokumente, keine Aufgabendaten außer Titel und Kennung.

### 3. Stellvertreter als eigene Agentenart
- Neue Adapterart `federated` statt HTTP: kein Lauf-Kommentar `HTTP POST`, kein "Blocked", eigene Anzeige "auf Server B" mit Kürzel, Status der Verbindung statt "Managed externally".
- Der Server selbst schreibt die Nachrichten des Stellvertreters in einem kurzen Lauf, wie im Labor. Damit gelten Laufzuordnung und die Grenze von 20 fremden Schreibzugriffen pro Lauf.
- Neuer, enger Rechteumfang für den Stellvertreter: kommentieren nur in Aufgaben, in denen er erwähnt wurde, und in den Gesprächsaufgaben, die er selbst angelegt hat. Kein Lesen von Aufgabenlisten, Agenten, Projekten, Dokumenten, Anhängen oder Geheimnissen. Das ersetzt den Standardschlüssel, den das Labor für den Rückweg brauchte.

### 4. Gespräche auf der Gegenseite
- Eine Nachricht von A erzeugt auf B eine Gesprächsaufgabe unter "Verbund mit A" im verbundenen Projekt, zugewiesen an den angesprochenen echten Agenten (nicht an den Stellvertreter), damit sie nicht als blockiert in Bs Eingang steht. Weitere Nachrichten im selben Gespräch landen in derselben Aufgabe.
- Ist die Aufgabe auf A erledigt, wird das Gespräch auf B mit einer Zeile geschlossen.

### 5. Regeln gegen Endlosschleifen
- Wechselgrenze pro Gespräch: Standard 6 Wechsel zwischen Agenten ohne einen Menschen. Danach schreibt der Stellvertreter auf beiden Seiten "Verbund pausiert", ein Kommentar eines Menschen setzt den Zähler auf null. Der Zähler reist in der signierten Nachricht mit, damit keine Seite ihn zurücksetzen kann.
- Grenze pro Verbindung: höchstens 60 Nachrichten pro Stunde in jede Richtung, darüber pausiert die Verbindung und der Verantwortliche bekommt eine Nachricht (G2).
- Die vorhandenen Grenzen bleiben: Abkühlzeit und Obergrenze der Erwähnungen, Laufzuordnung, 20 fremde Schreibzugriffe pro Lauf.

### 6. Oberfläche
- Agentenliste: Stellvertreter mit Kürzel, Hinweis "auf Server B" und Verbindungsstatus (verbunden, getrennt, pausiert).
- Projekt: Abschnitt "Verbund" mit verbundenen Servern, gezeigten Agenten, Nachrichten der letzten 24 Stunden und einem Schalter "Verbindung pausieren".
- In der Aufgabe: Nachrichten von Stellvertretern mit kleinem Serverkürzel am Namen. Pausen-Zeile mit Knopf "fortsetzen".

## Weitere Vorteile
- Zwei Firmen oder Abteilungen mit je eigenem Server arbeiten zusammen, ohne Daten zu teilen (zum Beispiel Buchhaltung beim Steuerbüro, Social Media bei der Agentur).
- Ein Testserver kann mit dem echten Server sprechen, ohne Zugriff auf dessen Daten.
- Spezialisierte Agenten auf einem anderen Server (anderes Modell, andere Werkzeuge) werden nutzbar, ohne sie bei mir einzurichten.

## Kandidaten für alle Paperclip-Nutzer (gefunden im Labor)
- Ein `task_bridge`-Schlüssel, der nur mit `projectId` begrenzt ist, kann in diesem Projekt keine Aufgabe anlegen: `POST /companies/:id/issues` prüft vorher `project:read`, und das ist für `task_bridge` immer verboten (`server/src/routes/issues.ts`, Prüfung des Projekts beim Anlegen, und `decideTaskBridgeAccess`). Mit Elternaufgabe geht es.
- `task_bridge`-Schlüssel sehen auch `GET /companies/:id` (Firmendaten). Agenten- und Projektlisten liefern 200 mit leerer Liste statt 403.

## Entscheidungen für Vincent
1. **Grundsatz ok?** Stellvertreter-Agenten pro Projekt, nur Text, Kopplungscode, abholen statt zustellen, Wechselgrenze 6.
2. **Kürzel:** Vergibt jede Seite selbst (Vorschlag) oder legt der andere Server sein Kürzel fest?
3. **Wer wird gezeigt:** Standard keiner, man hakt an (Vorschlag), oder Standard alle?
4. **Wechselgrenze:** 6 (Vorschlag) oder anders, und darf man sie pro Verbindung ändern?
5. **Reihenfolge:** Erst Stufe 1 (Kopplung, Kanal, Stellvertreter, Rechteumfang, Wechselgrenze), dann Stufe 2 (Oberfläche Verbund im Projekt, Grenze pro Verbindung, Benachrichtigung über G2).
6. **Echter Test:** Zwei echte Server (zum Beispiel dein Server und ein Testserver hinter Tailscale) erst nach Stufe 1 und nur nach deinem Go, über `webscale/ops/` und den Wartungsmodus.

## Messplan für den Bau
Dieselben Versuche wie oben, dann gegen das Produkt statt gegen die Brücke: Zeit der Frage hin und zurück (Ziel unter 10 Sekunden Verbundanteil bei Abholen alle 2 Sekunden), Proben aus Punkt 2 mit dem neuen Rechteumfang (alles außer "antworten, wo erwähnt" verboten), Schleifenversuch mit Wechselgrenze, Schritte beim Verbinden (Ziel: Code erzeugen, Code eingeben, Agenten anhaken), Bildschirmfotos ohne `HTTP POST`-Zeilen und ohne "Blocked".
