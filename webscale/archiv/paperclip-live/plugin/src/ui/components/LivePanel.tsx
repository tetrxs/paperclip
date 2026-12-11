import { useState } from "react";
import type { RunSummary } from "../data/api.js";
import { isActiveRun, useIssueRuns } from "../hooks/useIssueRuns.js";
import { formatClock, formatStart } from "./format.js";
import { LiveRuns, useAgentNames, useNow, type LiveTabViewProps } from "./LiveTab.js";
import { LIVE_STYLES } from "./styles.js";
import { runState } from "./summary.js";

export const PANEL_OPEN_KEY = "paperclip-live:panel-open";

const STATE_TEXT = { queued: "wartet", running: "läuft", done: "abgeschlossen", failed: "fehlgeschlagen", cancelled: "abgebrochen" } as const;

function readStoredChoice(): boolean | null {
  try {
    const value = window.localStorage.getItem(PANEL_OPEN_KEY);
    return value === null ? null : value === "true";
  } catch {
    return null;
  }
}

function storeChoice(open: boolean) {
  try {
    window.localStorage.setItem(PANEL_OPEN_KEY, String(open));
  } catch {
    // Remembering the choice is optional.
  }
}

function summaryText(runs: RunSummary[], names: Map<string, string>, now: number): string {
  if (!runs.length) return "Noch keine Läufe";
  const active = runs.filter(isActiveRun);
  const name = (run: RunSummary) => names.get(run.agentId) ?? "Agent";
  if (active.length) {
    const run = active[0];
    const started = Date.parse(run.startedAt ?? run.createdAt);
    const more = active.length > 1 ? ` und ${active.length - 1} weitere` : "";
    return run.status === "queued" ? `${name(run)} wartet auf Start${more}` : `${name(run)} arbeitet seit ${formatClock(now - started)} Min.${more}`;
  }
  const last = runs[0];
  return `${runs.length} ${runs.length === 1 ? "Lauf" : "Läufe"} · zuletzt ${name(last)}: ${STATE_TEXT[runState(last.status)]}, ${formatStart(last.finishedAt ?? last.startedAt ?? last.createdAt)}`;
}

/**
 * Compact Live view in the task thread (slot taskDetailView). Paperclip's
 * default task page hides the tab strip, so the tab alone is not visible there.
 * Closed it is one line; logs load only when it is open.
 */
export function LivePanelView(props: LiveTabViewProps) {
  const runsState = useIssueRuns(props.issueId, props.fetchRuns);
  const agentNames = useAgentNames(props.companyId, props.loadAgentNames);
  const [choice, setChoice] = useState<boolean | null>(() => readStoredChoice());
  const anyActive = runsState.runs.some(isActiveRun);
  const now = useNow(anyActive);
  const open = choice ?? anyActive;

  return (
    <div className="pl-live pl-panel" lang="de">
      <style>{LIVE_STYLES}</style>
      <details
        className="panel"
        open={open}
        onToggle={(event) => {
          const next = (event.currentTarget as HTMLDetailsElement).open;
          if (next !== open) {
            setChoice(next);
            storeChoice(next);
          }
        }}
      >
        <summary>
          <span className="caret" aria-hidden="true" />
          <span className="agent">Live</span>
          <span className={`dot ${anyActive ? "live" : runsState.runs.length ? "done" : ""}`} aria-hidden="true" />
          <span className="muted">{runsState.loading && !runsState.runs.length ? "Läufe werden geladen …" : summaryText(runsState.runs, agentNames, now)}</span>
        </summary>
        {open ? (
          <div className="panel-body">
            <LiveRuns runsState={runsState} agentNames={agentNames} fetchLogFor={props.fetchLogFor} />
          </div>
        ) : null}
      </details>
    </div>
  );
}
