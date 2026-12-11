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

export type AgentFreezeDeps = {
  listRunningRuns(agentId: string): Promise<Array<{ id: string; issueId: string | null }>>;
  cancelRun(runId: string, reason: string, options: {
    errorCode: string;
    suppressImmediateRecovery: boolean;
    resultJson: Record<string, unknown>;
  }): Promise<unknown>;
};

export type AgentResumeDeps = {
  /** Frozen runs of the agent that are not resumed yet and whose task is still open and still the agent's. */
  listFrozenRuns(agentId: string): Promise<Array<{ id: string; issueId: string }>>;
  /** Claims a frozen run for this resume; false when another resume claimed it first. */
  markResumed(runId: string, at: Date): Promise<boolean>;
  wakeup(agentId: string, options: Record<string, unknown>): Promise<unknown>;
};

export async function freezeAgentWork(deps: AgentFreezeDeps, agentId: string, now = new Date()) {
  const frozenRunIds: string[] = [];
  const resumeIssueIds: string[] = [];
  for (const run of await deps.listRunningRuns(agentId)) {
    try {
      await deps.cancelRun(run.id, "Frozen because the agent was paused", {
        errorCode: "agent_paused",
        suppressImmediateRecovery: true,
        resultJson: { frozen: { at: now.toISOString(), issueId: run.issueId } },
      });
    } catch {
      continue;
    }
    frozenRunIds.push(run.id);
    if (run.issueId) resumeIssueIds.push(run.issueId);
  }
  return { frozenRunIds, resumeIssueIds };
}

export async function resumeFrozenAgentWork(deps: AgentResumeDeps, agentId: string, now = new Date()) {
  const resumedIssueIds: string[] = [];
  const seen = new Set<string>();
  for (const run of await deps.listFrozenRuns(agentId)) {
    if (!(await deps.markResumed(run.id, now))) continue;
    if (seen.has(run.issueId)) continue;
    seen.add(run.issueId);
    try {
      await deps.wakeup(agentId, {
        source: "automation",
        triggerDetail: "system",
        reason: "resume_after_freeze",
        allowRunCoalescing: false,
        idempotencyKey: `resume_after_freeze:${run.id}`,
        payload: { issueId: run.issueId, frozenRunId: run.id },
        contextSnapshot: {
          issueId: run.issueId,
          taskId: run.issueId,
          wakeReason: "resume_after_freeze",
          frozenRunId: run.id,
          paperclipAgentMessage: { text: AGENT_FREEZE_RESUME_MESSAGE, source: "freeze" },
        },
      });
    } catch {
      continue;
    }
    resumedIssueIds.push(run.issueId);
  }
  return { resumedIssueIds };
}
