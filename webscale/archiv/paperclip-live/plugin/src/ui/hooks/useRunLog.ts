import { useEffect, useRef, useState } from "react";
import type { LiveEvent } from "../model/events.js";
import { startPoller } from "./poller.js";
import { createRunLogLoader, type FetchLog } from "./runLogLoader.js";

export const LOG_POLL_MS = 2000;

export interface RunLogState {
  events: LiveEvent[];
  error: Error | null;
  loading: boolean;
  retryInMs: number | null;
}

/** Reads the log of one run. A running run is polled every 2 s. */
export function useRunLog(
  runId: string,
  active: boolean,
  options: { logBytes?: number | null; enabled?: boolean; fetchLog?: FetchLog } = {},
): RunLogState {
  const [state, setState] = useState<RunLogState>({ events: [], error: null, loading: true, retryInMs: null });
  const activeRef = useRef(active);
  activeRef.current = active;
  const enabled = options.enabled ?? true;
  const pokeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!enabled) return undefined;
    setState({ events: [], error: null, loading: true, retryInMs: null });
    const loader = createRunLogLoader(runId, { active: () => activeRef.current, logBytes: options.logBytes ?? null, fetchLog: options.fetchLog });
    const poller = startPoller(
      async (signal) => {
        const step = await loader.step(signal);
        setState((previous) => ({ ...previous, events: loader.events(), loading: false, error: null }));
        return step;
      },
      {
        intervalMs: LOG_POLL_MS,
        onError: (error) =>
          setState((previous) => ({ ...previous, loading: false, error: error instanceof Error ? error : new Error(String(error)) })),
        onRetry: (delay) => setState((previous) => ({ ...previous, retryInMs: delay })),
      },
    );
    pokeRef.current = () => poller.poke();
    return () => poller.stop();
    // The log is read once per run; logBytes only matters for the first page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, enabled]);

  // A run that becomes active again (or a new status) needs a new look.
  useEffect(() => {
    if (active) pokeRef.current?.();
  }, [active]);

  return state;
}
