import type { AgentAppearance, IssueWaitingReason } from "@paperclipai/shared";
import type { LiveStep } from "./live-step";
import { waitingReasonView } from "./waiting-reason";

/** What an agent is doing, as one traffic light. */
export type ControlRoomState = "working" | "waiting" | "idle" | "paused" | "error";

export interface ControlRoomAgent {
  id: string;
  name: string;
  status: string;
  pauseReason?: string | null;
  title?: string | null;
  role?: string | null;
  appearance?: AgentAppearance | null;
}

export interface ControlRoomRun {
  id: string;
  agentId: string;
  issueId?: string | null;
  status: string;
  createdAt: string;
}

export interface ControlRoomIssue {
  id: string;
  identifier: string | null;
  title: string;
  status: string;
  assigneeAgentId: string | null;
  updatedAt: string | Date;
}

export interface ControlRoomInput {
  agents: readonly ControlRoomAgent[];
  liveRuns: readonly ControlRoomRun[];
  costsByAgent: readonly { agentId: string | null; costCents: number }[];
  pendingApprovals: readonly { id: string; requestedByAgentId: string | null }[];
  openIssues: readonly ControlRoomIssue[];
  waitingReasons: ReadonlyMap<string, IssueWaitingReason>;
  liveSteps: ReadonlyMap<string, LiveStep>;
}

export interface ControlRoomTile {
  agentId: string;
  name: string;
  title: string | null;
  appearance: AgentAppearance | null;
  state: ControlRoomState;
  /** One short line under the state: the step, the reason or what is next. */
  detail: string | null;
  task: { id: string; identifier: string | null; title: string } | null;
  step: string | null;
  costCents: number;
  pendingApprovals: number;
}

// Reasons that say nothing about the agent itself: the tile shows those states directly.
const NOT_A_WAIT = new Set<IssueWaitingReason["kind"]>(["queued", "agent_paused", "budget", "unassigned"]);

const time = (value: string | Date) => new Date(value).getTime();
const newestFirst = (a: ControlRoomIssue, b: ControlRoomIssue) => time(b.updatedAt) - time(a.updatedAt);

/**
 * One tile per agent, in the agents' own order. The state follows a fixed rank:
 * a running run means working; then paused; then error (agent status or a task
 * whose last run failed); then waiting (queued run, a task with a reason to wait,
 * open approvals); otherwise idle, with the next assigned task if there is one.
 */
export function buildControlRoomTiles(input: ControlRoomInput): ControlRoomTile[] {
  const issueById = new Map(input.openIssues.map((issue) => [issue.id, issue]));
  const taskOf = (issueId: string | null | undefined) => {
    const issue = issueId ? issueById.get(issueId) : undefined;
    return issue ? { id: issue.id, identifier: issue.identifier, title: issue.title } : null;
  };

  return input.agents
    .filter((agent) => agent.status !== "terminated")
    .map((agent) => {
      const runs = input.liveRuns.filter((run) => run.agentId === agent.id);
      const running = runs.filter((run) => run.status === "running").sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      const queued = runs.find((run) => run.status === "queued" || run.status === "scheduled_retry");
      const issues = input.openIssues.filter((issue) => issue.assigneeAgentId === agent.id).sort(newestFirst);
      const failed = issues.find((issue) => input.waitingReasons.get(issue.id)?.kind === "run_failed");
      const waiting = issues.find((issue) => {
        const reason = input.waitingReasons.get(issue.id);
        return reason && !NOT_A_WAIT.has(reason.kind) && reason.kind !== "run_failed";
      });
      const pendingApprovals = input.pendingApprovals.filter((approval) => approval.requestedByAgentId === agent.id).length;
      const base = {
        agentId: agent.id,
        name: agent.name,
        title: agent.title ?? null,
        appearance: agent.appearance ?? null,
        costCents: input.costsByAgent.find((row) => row.agentId === agent.id)?.costCents ?? 0,
        pendingApprovals,
        step: null as string | null,
      };
      const reasonText = (issue: ControlRoomIssue | undefined) => {
        const reason = issue ? input.waitingReasons.get(issue.id) : undefined;
        return reason ? waitingReasonView(reason).text : null;
      };

      if (running) {
        const step = running.issueId ? input.liveSteps.get(running.issueId)?.text ?? null : null;
        return { ...base, state: "working" as const, task: taskOf(running.issueId), step, detail: step };
      }
      if (agent.status === "paused") {
        return {
          ...base,
          state: "paused" as const,
          task: taskOf(issues[0]?.id),
          detail: agent.pauseReason === "budget" ? "Paused: budget used up" : null,
        };
      }
      if (agent.status === "error" || failed) {
        return { ...base, state: "error" as const, task: taskOf(failed?.id), detail: reasonText(failed) ?? "Error" };
      }
      if (queued) {
        return { ...base, state: "waiting" as const, task: taskOf(queued.issueId), detail: queued.status === "queued" ? "Queued" : "Retry scheduled" };
      }
      if (waiting) {
        return { ...base, state: "waiting" as const, task: taskOf(waiting.id), detail: reasonText(waiting) };
      }
      if (pendingApprovals > 0) {
        return {
          ...base,
          state: "waiting" as const,
          task: null,
          detail: `${pendingApprovals} approval${pendingApprovals === 1 ? "" : "s"} open`,
        };
      }
      const next = issues.find((issue) => issue.status === "todo" || issue.status === "in_progress");
      return {
        ...base,
        state: "idle" as const,
        task: taskOf(next?.id),
        detail: next ? `Next: ${next.identifier ?? next.title}` : null,
      };
    });
}

export interface ControlRoomSummary extends Record<ControlRoomState, number> {
  costCents: number;
}

/** Counts per state and today's total cost, for the header line. */
export function summarizeControlRoom(tiles: readonly Pick<ControlRoomTile, "state" | "costCents">[]): ControlRoomSummary {
  const summary: ControlRoomSummary = { working: 0, waiting: 0, idle: 0, paused: 0, error: 0, costCents: 0 };
  for (const tile of tiles) {
    summary[tile.state] += 1;
    summary.costCents += tile.costCents;
  }
  return summary;
}
