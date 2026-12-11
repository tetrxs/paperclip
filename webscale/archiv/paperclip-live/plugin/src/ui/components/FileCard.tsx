import type { FileEvent } from "../model/events.js";
import { DiffView } from "./DiffView.js";
import { formatNumber, plural } from "./format.js";

const ACTION_LABEL: Record<FileEvent["action"], string> = { edit: "Bearbeitet", create: "Neu angelegt", delete: "Gelöscht" };

export function FileCard({ event }: { event: FileEvent }) {
  const running = event.status === "running";
  return (
    <section className={`card${event.status === "error" ? " err" : ""}`} aria-label={`${ACTION_LABEL[event.action]}: ${event.path}`}>
      <div className="card-h">
        <span className="tool">{running ? "Wird geschrieben" : ACTION_LABEL[event.action]}</span>
        <span className="path">{event.path}</span>
        {!event.hidden ? (
          <span className="meta">
            {event.linesAdded || event.charsAdded ? (
              <span className="add">
                +{plural(event.linesAdded, "Zeile", "Zeilen")} · +{formatNumber(event.charsAdded)} Zeichen
              </span>
            ) : null}
            {event.linesRemoved || event.charsRemoved ? (
              <span className="rem">
                −{plural(event.linesRemoved, "Zeile", "Zeilen")} · −{formatNumber(event.charsRemoved)} Zeichen
              </span>
            ) : null}
          </span>
        ) : null}
      </div>
      {event.hidden ? (
        <div className="card-f">Inhalt verborgen: sensible Datei. Nur der Pfad wird angezeigt.</div>
      ) : event.hunks.length ? (
        <DiffView path={event.path} hunks={event.hunks} />
      ) : event.action === "delete" ? null : (
        <div className="card-f">Keine Zeilen geändert.</div>
      )}
      {event.tool === "Bash" && !event.hidden ? <div className="card-f">Geändert per Befehl</div> : null}
      {event.status === "error" ? <div className="card-f rem">Die Änderung ist fehlgeschlagen.</div> : null}
    </section>
  );
}
