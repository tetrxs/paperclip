import { useMemo, useRef, useState } from "react";
import type { RunSummary } from "../data/api.js";
import type { FetchLog } from "../hooks/runLogLoader.js";
import { isActiveRun } from "../hooks/useIssueRuns.js";
import { useRunLog } from "../hooks/useRunLog.js";
import { CommandCard } from "./CommandCard.js";
import { FileCard } from "./FileCard.js";
import { RunHeader } from "./RunHeader.js";
import { summarize } from "./summary.js";
import { Notice, TextBlock } from "./TextBlock.js";

interface Props {
  run: RunSummary;
  agentName: string;
  defaultOpen: boolean;
  now: number;
  fetchLog?: FetchLog;
}

/** One run: header plus cards. The log of a closed run loads when it is opened. */
export function RunBlock({ run, agentName, defaultOpen, now, fetchLog }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const active = isActiveRun(run);
  const { events, error, loading } = useRunLog(run.runId, active, { logBytes: run.logBytes, enabled: open, fetchLog });
  const stats = useMemo(() => (open && !loading ? summarize(events) : null), [events, loading, open]);
  const endRef = useRef<HTMLDivElement>(null);

  return (
    <details className="run" open={open} onToggle={(event) => setOpen((event.currentTarget as HTMLDetailsElement).open)} data-run-id={run.runId}>
      <RunHeader run={run} agentName={agentName} stats={stats} now={now} />
      {open ? (
        <div className="run-body">
          {loading && !events.length ? <p className="muted">Protokoll wird geladen …</p> : null}
          {error && !events.length ? <div className="note">Das Protokoll dieses Laufs konnte nicht geladen werden.</div> : null}
          {!loading && !error && !events.length ? <p className="muted">In diesem Lauf gibt es noch nichts anzuzeigen.</p> : null}
          {events.map((event) =>
            event.kind === "file" ? (
              <FileCard key={event.id} event={event} />
            ) : event.kind === "command" ? (
              <CommandCard key={event.id} event={event} />
            ) : event.kind === "text" ? (
              <TextBlock key={event.id} event={event} />
            ) : (
              <Notice key={event.id} event={event} />
            ),
          )}
          <div ref={endRef} />
          {active && events.length > 6 ? (
            <div className="live-bar">
              <button type="button" className="btn" onClick={() => endRef.current?.scrollIntoView({ block: "end" })}>
                ↓ Zum Ende springen
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </details>
  );
}
