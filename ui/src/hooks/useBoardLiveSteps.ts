import { useMemo } from "react";
import type { LiveRunForIssue } from "../api/heartbeats";
import { useLiveRunTranscripts } from "../components/transcript/useLiveRunTranscripts";
import { liveStepsByIssue, type LiveStep } from "../lib/live-step";

// A card needs one line, not a scrollback: read only the log tail once per
// live run, then follow the realtime stream like the dashboard ticker does.
const BOARD_LOG_READ_LIMIT_BYTES = 16_000;
const BOARD_MAX_CHUNKS_PER_RUN = 40;
const EMPTY_RUNS: LiveRunForIssue[] = [];

/** Current step of every task that has a live run, for board cards. */
export function useBoardLiveSteps({
  companyId,
  liveRuns,
  enabled,
}: {
  companyId: string | null | undefined;
  liveRuns: readonly LiveRunForIssue[] | undefined;
  enabled: boolean;
}): ReadonlyMap<string, LiveStep> {
  const runs = useMemo(
    () => (enabled ? (liveRuns ?? EMPTY_RUNS).filter((run) => run.issueId && run.status === "running") : EMPTY_RUNS),
    [enabled, liveRuns],
  );
  const { transcriptByRun } = useLiveRunTranscripts({
    runs,
    companyId,
    maxChunksPerRun: BOARD_MAX_CHUNKS_PER_RUN,
    logReadLimitBytes: BOARD_LOG_READ_LIMIT_BYTES,
    enabled: enabled && runs.length > 0,
  });
  return useMemo(() => liveStepsByIssue(runs, transcriptByRun), [runs, transcriptByRun]);
}
