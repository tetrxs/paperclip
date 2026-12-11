import { useState } from "react";
import { copyTextToClipboard } from "@paperclipai/plugin-sdk/ui";
import type { CommandEvent } from "../model/events.js";
import { formatDuration, formatNumber, plural } from "./format.js";

export const OUTPUT_TAIL_LINES = 200;
const MORE_LINES = 1000;

function ExitBadge({ event }: { event: CommandEvent }) {
  if (event.status === "running") {
    return (
      <span className="badge">
        <span className="dot live" aria-hidden="true" />
        Läuft
      </span>
    );
  }
  const failed = event.status === "error";
  const label = event.exitCode === null ? (failed ? "Fehler" : "Fertig") : `Exit ${event.exitCode}`;
  return (
    <span className="badge">
      <span className={`dot ${failed ? "err" : "done"}`} aria-hidden="true" />
      {label}
    </span>
  );
}

function Output({ event }: { event: CommandEvent }) {
  const lines = event.output ? event.output.replace(/\n$/, "").split("\n") : [];
  const [shown, setShown] = useState(OUTPUT_TAIL_LINES);
  if (!lines.length) return null;
  const start = Math.max(0, lines.length - shown);
  const visible = lines.slice(start);
  const failed = event.status === "error";
  const label =
    event.status === "running"
      ? `Ausgabe (bisher ${plural(lines.length, "Zeile", "Zeilen")})`
      : `Ausgabe anzeigen (${plural(lines.length, "Zeile", "Zeilen")})`;
  return (
    <details className="out" open={failed || event.status === "running"}>
      <summary>
        {label}
        {start > 0 ? <span>· letzte {formatNumber(visible.length)} von {formatNumber(lines.length)}</span> : null}
      </summary>
      <pre tabIndex={0}>{visible.join("\n")}</pre>
      {start > 0 ? (
        <div className="card-f">
          <span>Der Anfang ist ausgeblendet, damit die Seite bedienbar bleibt.</span>
          <button type="button" className="btn" onClick={() => setShown((value) => value + MORE_LINES)}>
            Weitere {formatNumber(MORE_LINES)} Zeilen laden
          </button>
          <button type="button" className="btn" onClick={() => void copyTextToClipboard(event.output)}>
            Kopieren
          </button>
        </div>
      ) : null}
    </details>
  );
}

export function CommandCard({ event }: { event: CommandEvent }) {
  const failed = event.status === "error";
  return (
    <section className={`card${failed ? " err" : ""}`} aria-label={`Befehl: ${event.command}`}>
      <div className="card-h">
        <span className="tool">Befehl</span>
        <ExitBadge event={event} />
        {event.description ? <span className="tool">{event.description}</span> : null}
        {event.durationMs !== null ? <span className="meta muted">{formatDuration(event.durationMs)}</span> : null}
      </div>
      <div className="cmd">
        <span className="p" aria-hidden="true">
          $
        </span>
        <span>{event.command}</span>
      </div>
      {event.tests ? (
        <div className="tests">
          {event.tests.failed ? <span className="bad">{formatNumber(event.tests.failed)} fehlgeschlagen</span> : null}
          <span className="ok">{formatNumber(event.tests.passed)} bestanden</span>
          {event.tests.skipped ? <span className="muted">{formatNumber(event.tests.skipped)} übersprungen</span> : null}
          <span className="muted">{event.tests.tool}</span>
        </div>
      ) : null}
      {event.note ? <div className="card-f">{event.note}</div> : null}
      <Output event={event} />
      {event.status === "running" ? (
        <div className="running-note">Warte auf Ergebnis. Exit-Status und Testergebnis erscheinen, sobald der Befehl endet.</div>
      ) : null}
    </section>
  );
}
