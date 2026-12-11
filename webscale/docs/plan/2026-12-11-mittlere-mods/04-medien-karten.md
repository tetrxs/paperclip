# M4 Medien-Karten

## Was
Bilder, Videos, PDFs und Screenshots, die ein Agent erzeugt, stehen im Chat als Vorschau, ohne Download. Bei zwei Fassungen desselben Bildes (vorher, nachher) ein Regler zum Vergleichen. Gilt für jede Arbeit: Social-Media-Grafiken, Oberflächen, Dokumente, Rechnungen.

## Was Paperclip schon hat
- Anhänge mit Inhaltstyp (`issue_attachments`, `assets`), erlaubt sind Bilder, Video, PDF; Inhalt per `GET /attachments/:id/content` mit Range (Video-Spulen geht).
- Im Chat: Bildgruppen (`TaskChatImageGrid`, `image-resources.ts`), Bild- und Videovorschau in `RichWorkProductCard`, Galerie `ImageGalleryModal` (Bild und Video), Screenshot-Raster in `TaskChatBubble`.
- Es fehlen: PDF-Vorschau (nur Download-Link), Vergleichsregler, Erkennung von Screenshots in Werkzeugausgaben, PDF in der Bilanz (K4 zählt es unter "files").

## Wie entwickeln
1. PDF: Vorschau der ersten Seite im Chat über den eingebauten PDF-Betrachter des Browsers (`<object>` auf die Inhaltsroute, mit Rückfall auf Link), Vollansicht im vorhandenen Modal. Keine neue Bibliothek. Komponententest.
2. Vergleich: reine Funktion `pairBeforeAfter(images)`: Paar, wenn Metadaten `replacesAttachmentId` gesetzt sind oder die Dateinamen sich nur durch before/after, vorher/nachher, v1/v2 unterscheiden. Komponente `BeforeAfterSlider` (Tastatur bedienbar, Tokens). Unit- und Komponententests.
3. Screenshots in Werkzeugausgaben: Wenn ein Werkzeugergebnis auf eine Datei zeigt, die als Anhang derselben Aufgabe hochgeladen wurde (gleicher Dateiname, gleicher Lauf), die Vorschau an dieser Stelle zeigen. Reine Funktion plus Test.
4. Bilanz: PDF als eigene Zahl ("2 PDFs"). Erweiterung von `issue-outcomes.ts`, Test.

## Wie prüfen
- Szenario `medien` (neu in `measure.mjs`): Mia lädt zwei Bildfassungen, ein PDF, ein Video und einen Screenshot aus einem Werkzeuglauf hoch.
- Zahlen: Anteil der Medien, die ohne Klick sichtbar sind (vorher und nachher), Klicks bis zum Vergleich der Fassungen, Ladezeit und übertragene Bytes beim Öffnen des Chats (PDF-Vorschau darf das Laden nicht spürbar bremsen), Konsolenfehler.
- Prüfskript `webscale/lab/mediacheck.mjs`, Screenshots hell und dunkel, schmal.

## Nachtrag nach der Umsetzung (2026-12-11)
- Kein `replacesAttachmentId`: Anhänge haben kein Metadatenfeld, ein neues wäre eine Schemaänderung. Die Paarung liest nur Dateinamen.
- Punkt 3 (Screenshot an der Stelle des Werkzeugaufrufs) nicht gebaut: Der Screenshot steht schon ohne Klick in der Bildgruppe des Laufs, der Werkzeugaufruf ist eingeklappt. Eine zweite Kopie bringt nichts.
- Video spielt jetzt auch direkt im Chat (vorher nur in der Galerie).
- Messung: `webscale/docs/messungen/2026-12-11-m4-medien-karten.md`.
