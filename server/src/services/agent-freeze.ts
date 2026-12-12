// Pausing an agent freezes its work instead of throwing it away (G1 stage B).
//
// Pause: each running run stops and is marked frozen in its result. Recovery is
// told a successor follows, so it does not mark the task stranded. Queued runs
// are left alone: they wait for the pause as well.
//
// Resume: every frozen run the agent has not resumed yet wakes its task again
// with a short note, and the adapter continues in the saved session. The marks
// live on the runs in the database, so a restart while paused loses nothing.
// A wake cannot be sent at pause time: admission refuses a paused agent and
// saves only people's messages for later.

export const AGENT_FREEZE_RESUME_MESSAGE =
  "You were paused in the middle of this task and have now been resumed. " +
  "Continue where you left off and do not repeat steps you already finished.";

/** How long a running tool may finish before the run is frozen anyway (Vincent: 120 s). */
export const FREEZE_TOOL_GRACE_MS = 120_000;

export function freezeResumeMessage(interruptedTool?: string | null) {
  if (!interruptedTool) return AGENT_FREEZE_RESUME_MESSAGE;
  return `${AGENT_FREEZE_RESUME_MESSAGE} Your ${interruptedTool} call was still running when you were paused ` +
    "and was stopped; check whether it finished before you run it again.";
}

export type AgentFreezeDeps = {
  listRunningRuns(agentId: string): Promise<Array<{ id: string; issueId: string | null }>>;
  cancelRun(runId: string, reason: string, options: {
    errorCode: string;
    suppressImmediateRecovery: boolean;
    resultJson: Record<string, unknown>;
  }): Promise<unknown>;
  /** Safe point: the tool a run is in the middle of, and a wait until it is done. */
  safePoint?: {
    openTool(runId: string): string | null;
    wait(runId: string, limitMs: number): Promise<{ waitedForTool: string | null; timedOut: boolean }>;
  };
  /** False once the agent was resumed while a run still waited for its tool. */
  stillPaused?(agentId: string): Promise<boolean>;
  /**
   * After a run froze late: let the pause's own stop pass run as soon as the
   * stopped run has ended, not on its backoff.
   */
  afterLateFreeze?(agentId: string, runId: string): Promise<unknown>;
  limitMs?: number;
};

export type AgentResumeDeps = {
  /** Frozen runs of the agent that are not resumed yet and whose task is still open and still the agent's. */
  listFrozenRuns(agentId: string): Promise<Array<{ id: string; issueId: string; interruptedTool?: string | null }>>;
  /** Claims a frozen run for this resume; false when another resume claimed it first. */
  markResumed(runId: string, at: Date): Promise<boolean>;
  wakeup(agentId: string, options: Record<string, unknown>): Promise<unknown>;
  retryDelaysMs?: number[];
  sleep?(ms: number): Promise<void>;
  onWakeError?(runId: string, error: unknown, attempt: number): void;
};

export async function freezeAgentWork(deps: AgentFreezeDeps, agentId: string, now = new Date()) {
  const frozenRunIds: string[] = [];
  const resumeIssueIds: string[] = [];
  const waitingRunIds: string[] = [];
  const waits: Promise<void>[] = [];

  const freeze = async (run: { id: string; issueId: string | null }, at: Date, extra: Record<string, unknown> = {}) => {
    try {
      await deps.cancelRun(run.id, "Frozen because the agent was paused", {
        errorCode: "agent_paused",
        suppressImmediateRecovery: true,
        resultJson: { frozen: { at: at.toISOString(), issueId: run.issueId, ...extra } },
      });
      return true;
    } catch {
      return false;
    }
  };

  for (const run of await deps.listRunningRuns(agentId)) {
    // A tool is running (a test, a build): let it finish first, in the
    // background, so the pause answers at once.
    if (deps.safePoint?.openTool(run.id)) {
      waitingRunIds.push(run.id);
      if (run.issueId) resumeIssueIds.push(run.issueId);
      const limitMs = deps.limitMs ?? FREEZE_TOOL_GRACE_MS;
      const started = Date.now();
      waits.push((async () => {
        const waited = await deps.safePoint!.wait(run.id, limitMs).catch(() => ({ waitedForTool: null, timedOut: true }));
        if (deps.stillPaused && !(await deps.stillPaused(agentId).catch(() => true))) return;
        await freeze(run, new Date(), {
          waitedMs: Date.now() - started,
          ...(waited.waitedForTool ? { waitedForTool: waited.waitedForTool } : {}),
          ...(waited.timedOut && waited.waitedForTool ? { interruptedTool: waited.waitedForTool } : {}),
        });
        await deps.afterLateFreeze?.(agentId, run.id).catch(() => undefined);
      })());
      continue;
    }
    if (!(await freeze(run, now))) continue;
    frozenRunIds.push(run.id);
    if (run.issueId) resumeIssueIds.push(run.issueId);
  }
  return { frozenRunIds, resumeIssueIds, waitingRunIds, settled: Promise.all(waits).then(() => undefined) };
}

/** A resume right after a freeze can reach the task while the frozen process still shuts down. */
// The agent turns invokable only once the pause's stop pass has run, which can
// take its backoff (up to a minute) after a late freeze. Retry every two seconds
// for about three minutes, so the task follows within seconds of that moment.
export const FREEZE_RESUME_RETRY_DELAYS_MS = [500, 1000, ...Array.from({ length: 90 }, () => 2000)];

export async function resumeFrozenAgentWork(deps: AgentResumeDeps, agentId: string, now = new Date()) {
  const resumedIssueIds: string[] = [];
  const retryingIssueIds: string[] = [];
  const retries: Promise<void>[] = [];
  const seen = new Set<string>();
  const delays = deps.retryDelaysMs ?? FREEZE_RESUME_RETRY_DELAYS_MS;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  for (const run of await deps.listFrozenRuns(agentId)) {
    if (!(await deps.markResumed(run.id, now))) continue;
    if (seen.has(run.issueId)) continue;
    seen.add(run.issueId);
    const wake = (attempt: number) => deps.wakeup(agentId, {
      source: "automation",
      triggerDetail: "system",
      reason: "resume_after_freeze",
      allowRunCoalescing: false,
      idempotencyKey: attempt === 0 ? `resume_after_freeze:${run.id}` : `resume_after_freeze:${run.id}:${attempt}`,
      payload: { issueId: run.issueId, frozenRunId: run.id },
      contextSnapshot: {
        issueId: run.issueId,
        taskId: run.issueId,
        wakeReason: "resume_after_freeze",
        frozenRunId: run.id,
        paperclipAgentMessage: { text: freezeResumeMessage(run.interruptedTool), source: "freeze" },
      },
    });
    try {
      await wake(0);
      resumedIssueIds.push(run.issueId);
    } catch (error) {
      deps.onWakeError?.(run.id, error, 0);
      // Try again in the background, so the resume answers at once.
      retryingIssueIds.push(run.issueId);
      retries.push((async () => {
        for (const [index, delay] of delays.entries()) {
          await sleep(delay);
          try {
            await wake(index + 1);
            return;
          } catch (retryError) {
            deps.onWakeError?.(run.id, retryError, index + 1);
          }
        }
      })());
    }
  }
  return { resumedIssueIds, retryingIssueIds, settled: Promise.all(retries).then(() => undefined) };
}
