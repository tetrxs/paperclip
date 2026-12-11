import { useEffect, useState } from "react";
import { fetchAgentNames, LiveApiError, type RunSummary } from "../data/api.js";
import type { FetchLog } from "../hooks/runLogLoader.js";
import { isActiveRun, useIssueRuns, type IssueRunsState } from "../hooks/useIssueRuns.js";
import { RunBlock } from "./RunBlock.js";
import { LIVE_STYLES } from "./styles.js";

export interface LiveTabViewProps {
  issueId: string;
  companyId: string | null;
  /** For tests: replace the API calls. */
  fetchRuns?: (issueId: string, signal: AbortSignal) => Promise<RunSummary[]>;
  fetchLogFor?: (runId: string) => FetchLog;
  loadAgentNames?: (companyId: string) => Promise<Map<string, string>>;
}

export function useNow(enabled: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [enabled]);
  return now;
}

function LoadingState() {
  return (
    <div role="status" aria-busy="true">
      <p className="muted">Läufe werden geladen …</p>
      {[0, 1, 2].map((index) => (
        <div key={index} className="sk-card" aria-hidden="true">
          <div className="sk" style={{ width: "40%" }} />
          <div className="sk" style={{ width: "85%" }} />
          <div className="sk" style={{ width: "60%" }} />
        </div>
      ))}
    </div>
  );
}

function ErrorState({ error, retryInMs, onRetry }: { error: Error; retryInMs: number | null; onRetry: () => void }) {
  const forbidden = error instanceof LiveApiError && error.status === 403;
  return (
    <div className="alert" role="alert">
      <strong>{forbidden ? "Kein Zugriff." : "Die Läufe konnten nicht geladen werden."}</strong>
      <span>
        {forbidden
          ? "Du darfst die Läufe dieser Aufgabe nicht sehen."
          : `Bereits angezeigte Läufe bleiben sichtbar.${retryInMs ? ` Nächster Versuch automatisch in ${Math.round(retryInMs / 1000)} Sek.` : ""}`}
      </span>
      {!forbidden ? (
        <button type="button" className="btn" onClick={onRetry}>
          Erneut laden
        </button>
      ) : null}
    </div>
  );
}

export function useAgentNames(companyId: string | null, loadAgentNames?: (companyId: string) => Promise<Map<string, string>>) {
  const [agentNames, setAgentNames] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    if (!companyId) return;
    let cancelled = false;
    (loadAgentNames ?? ((id: string) => fetchAgentNames(id)))(companyId)
      .then((names) => {
        if (!cancelled) setAgentNames(names);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [companyId, loadAgentNames]);
  return agentNames;
}

/** The Live tab: all runs of the issue, newest first. */
export function LiveTabView(props: LiveTabViewProps) {
  const runsState = useIssueRuns(props.issueId, props.fetchRuns);
  const agentNames = useAgentNames(props.companyId, props.loadAgentNames);
  return (
    <div className="pl-live" lang="de">
      <style>{LIVE_STYLES}</style>
      <LiveRuns runsState={runsState} agentNames={agentNames} fetchLogFor={props.fetchLogFor} />
    </div>
  );
}

/** Runs of an issue with header bar and states. Shared by the tab and the panel. */
export function LiveRuns({
  runsState,
  agentNames,
  fetchLogFor,
}: {
  runsState: IssueRunsState;
  agentNames: Map<string, string>;
  fetchLogFor?: (runId: string) => FetchLog;
}) {
  const { runs, error, loading, retryInMs, updatedAt, reload } = runsState;
  const anyActive = runs.some(isActiveRun);
  const now = useNow(anyActive);
  return (
    <>
      <div className="bar">
        <h2>
          Läufe dieser Aufgabe {runs.length ? <span className="muted">({runs.length})</span> : null}
        </h2>
        {anyActive && updatedAt ? (
          <span className="badge" role="status">
            <span className="dot live" aria-hidden="true" />
            Aktualisiert vor {Math.max(0, Math.round((now - updatedAt) / 1000))} Sek.
          </span>
        ) : null}
      </div>
      {error ? <ErrorState error={error} retryInMs={retryInMs} onRetry={reload} /> : null}
      {loading && !runs.length ? <LoadingState /> : null}
      {!loading && !error && !runs.length ? (
        <div className="state">
          <h3>Noch keine Läufe</h3>
          <p>Sobald ein Agent an dieser Aufgabe arbeitet, siehst du hier seine Dateiänderungen, Befehle und Zwischentexte.</p>
        </div>
      ) : null}
      {runs.map((run, index) => (
        <RunBlock
          key={run.runId}
          run={run}
          agentName={agentNames.get(run.agentId) ?? "Agent"}
          defaultOpen={index === 0 || isActiveRun(run)}
          now={now}
          fetchLog={fetchLogFor?.(run.runId)}
        />
      ))}
    </>
  );
}
