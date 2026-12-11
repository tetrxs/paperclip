import { useCallback, useEffect, useRef, useState } from "react";
import { fetchIssueRuns, type RunSummary } from "../data/api.js";
import { startPoller, type Poller } from "./poller.js";

export const RUNS_POLL_MS = 5000;

export const isActiveRun = (run: Pick<RunSummary, "status">) => run.status === "queued" || run.status === "running";

export interface IssueRunsState {
  runs: RunSummary[];
  error: Error | null;
  loading: boolean;
  retryInMs: number | null;
  updatedAt: number | null;
  reload: () => void;
}

/** Runs of an issue, newest first. Polled every 5 s while a run is queued or running. */
export function useIssueRuns(
  issueId: string,
  fetchRuns: (issueId: string, signal: AbortSignal) => Promise<RunSummary[]> = (id, signal) => fetchIssueRuns(id, fetch, signal),
): IssueRunsState {
  const [state, setState] = useState<Omit<IssueRunsState, "reload">>({ runs: [], error: null, loading: true, retryInMs: null, updatedAt: null });
  const pollerRef = useRef<Poller | null>(null);

  useEffect(() => {
    setState({ runs: [], error: null, loading: true, retryInMs: null, updatedAt: null });
    const poller = startPoller(
      async (signal) => {
        const runs = [...(await fetchRuns(issueId, signal))].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
        setState((previous) => ({ ...previous, runs, loading: false, error: null, updatedAt: Date.now() }));
        return runs.some(isActiveRun) ? "wait" : "stop";
      },
      {
        intervalMs: RUNS_POLL_MS,
        onError: (error) =>
          setState((previous) => ({ ...previous, loading: false, error: error instanceof Error ? error : new Error(String(error)) })),
        onRetry: (delay) => setState((previous) => ({ ...previous, retryInMs: delay })),
      },
    );
    pollerRef.current = poller;
    return () => poller.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issueId]);

  const reload = useCallback(() => pollerRef.current?.poke(), []);
  return { ...state, reload };
}
