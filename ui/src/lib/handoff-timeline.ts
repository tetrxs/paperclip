import type { ActivityEvent } from "@paperclipai/shared";

/** working: a run of the agent is active. queued: the agent holds the task but no run is active. waiting: someone else or something else holds it up. */
export type HandoffSegmentKind = "working" | "queued" | "waiting";

export interface HandoffSegment {
  kind: HandoffSegmentKind;
  agentId: string | null;
  userId: string | null;
  /** Why the task waited; null for working and queued time. */
  reason: string | null;
  from: string;
  to: string;
  ms: number;
}

export interface HandoffRun {
  runId: string;
  agentId: string;
  status: string;
  startedAt: string | null;
  finishedAt: string | null;
  /** The task the run was started for; a run for another task only touched this one. */
  contextIssueId?: string | null;
}

export interface HandoffTimeline {
  start: string;
  end: string;
  /** The task is still open: the last segment runs until now. */
  open: boolean;
  segments: HandoffSegment[];
  runs: { runId: string; agentId: string; status: string; at: string }[];
  summary: {
    totalMs: number;
    handoffs: number;
    workingMsByAgent: Record<string, number>;
    /** Queued and waiting time together: everything that was not work. */
    waitingMs: number;
    longestWait: { reason: string; ms: number } | null;
  };
}

export interface HandoffTimelineInput {
  /** This task's id: runs started for another task are not counted as work on it. */
  issueId?: string;
  activity: readonly ActivityEvent[] | null | undefined;
  runs: readonly HandoffRun[] | null | undefined;
  current: { status: string; assigneeAgentId: string | null; assigneeUserId: string | null; createdAt?: string | Date | null };
  now: Date;
  /** M3 reason for the task's current wait; it names the open waiting segment. */
  currentReason?: string | null;
}

interface Holder {
  agentId: string | null;
  userId: string | null;
}

interface Change {
  t: number;
  status?: string | null;
  holder?: Partial<Holder>;
}

const CLOSED = new Set(["done", "cancelled"]);
const WAIT_REASON: Record<string, string> = { blocked: "Blocked", in_review: "In review", backlog: "Backlog" };

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
const has = (obj: Record<string, unknown>, key: string) => Object.prototype.hasOwnProperty.call(obj, key);
const str = (value: unknown): string | null => (typeof value === "string" && value.length > 0 ? value : null);
const ms = (value: string | Date) => new Date(value).getTime();
const toIso = (t: number) => new Date(t).toISOString();

function changesFromActivity(activity: readonly ActivityEvent[]): { created: Change | null; changes: Change[] } {
  let created: Change | null = null;
  const changes: Change[] = [];
  for (const event of activity) {
    const details = record(event.details);
    if (!details) continue;
    const t = ms(event.createdAt);
    if (event.action === "issue.created") {
      created = {
        t,
        status: str(details.status),
        holder: { agentId: str(details.assigneeAgentId), userId: str(details.assigneeUserId) },
      };
    } else if (event.action === "issue.checked_out") {
      const agentId = str(details.agentId);
      changes.push({ t, status: str(details.status), holder: agentId ? { agentId, userId: null } : undefined });
    } else if (event.action === "issue.updated") {
      const change: Change = { t };
      if (has(details, "status")) change.status = str(details.status);
      if (has(details, "assigneeAgentId") || has(details, "assigneeUserId")) {
        change.holder = {};
        if (has(details, "assigneeAgentId")) change.holder.agentId = str(details.assigneeAgentId);
        if (has(details, "assigneeUserId")) change.holder.userId = str(details.assigneeUserId);
      }
      if (change.status !== undefined || change.holder) changes.push(change);
    }
  }
  changes.sort((a, b) => a.t - b.t);
  return { created, changes };
}

/**
 * Who held a task and when, cut into working, queued and waiting time, from the
 * task's activity and runs. Active runs mark work (and name the agent); blocked,
 * in-review, unassigned or person-held time is a wait with a reason.
 */
export function buildHandoffTimeline(input: HandoffTimelineInput): HandoffTimeline {
  const activity = [...(input.activity ?? [])].sort((a, b) => ms(a.createdAt) - ms(b.createdAt));
  const { created, changes } = changesFromActivity(activity);
  const runs = (input.runs ?? []).filter((run) =>
    run.startedAt && (!input.issueId || !run.contextIssueId || run.contextIssueId === input.issueId));
  const nowMs = input.now.getTime();

  const firstPrevious = activity.map((e) => record(record(e.details)?._previous)).find((p) => p && has(p, "status"));
  let status = created?.status ?? str(firstPrevious?.status) ?? input.current.status;
  let holder: Holder = created?.holder
    ? { agentId: created.holder.agentId ?? null, userId: created.holder.userId ?? null }
    : { agentId: input.current.assigneeAgentId, userId: input.current.assigneeUserId };

  const candidates = [
    created?.t,
    input.current.createdAt ? ms(input.current.createdAt) : undefined,
    activity[0] ? ms(activity[0].createdAt) : undefined,
    ...runs.map((run) => ms(run.startedAt!)),
  ].filter((t): t is number => typeof t === "number" && Number.isFinite(t));
  const start = created?.t ?? (input.current.createdAt ? ms(input.current.createdAt) : Math.min(nowMs, ...candidates));

  const closing = CLOSED.has(input.current.status)
    ? [...changes].reverse().find((change) => change.status && CLOSED.has(change.status))?.t
    : undefined;
  const open = !CLOSED.has(input.current.status);
  const lastRunEnd = Math.max(start, ...runs.map((run) => (run.finishedAt ? ms(run.finishedAt) : start)));
  const end = open ? nowMs : closing ?? lastRunEnd;

  const points = new Set<number>([start, end]);
  for (const change of changes) if (change.t > start && change.t < end) points.add(change.t);
  for (const run of runs) {
    for (const t of [ms(run.startedAt!), run.finishedAt ? ms(run.finishedAt) : end]) if (t > start && t < end) points.add(t);
  }
  const sorted = [...points].sort((a, b) => a - b);

  const segments: HandoffSegment[] = [];
  let next = 0;
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const from = sorted[i];
    const to = sorted[i + 1];
    while (next < changes.length && changes[next].t <= from) {
      const change = changes[next];
      if (change.status !== undefined) status = change.status ?? status;
      if (change.holder) holder = { agentId: change.holder.agentId !== undefined ? change.holder.agentId : holder.agentId, userId: change.holder.userId !== undefined ? change.holder.userId : holder.userId };
      next += 1;
    }
    const mid = (from + to) / 2;
    const active = runs.find((run) => ms(run.startedAt!) <= mid && (run.finishedAt ? ms(run.finishedAt) : end) > mid);
    let segment: Omit<HandoffSegment, "from" | "to" | "ms">;
    if (active) segment = { kind: "working", agentId: active.agentId, userId: null, reason: null };
    else if (status && WAIT_REASON[status]) segment = { kind: "waiting", agentId: holder.agentId, userId: holder.userId, reason: WAIT_REASON[status] };
    else if (holder.userId && !holder.agentId) segment = { kind: "waiting", agentId: null, userId: holder.userId, reason: "With a person" };
    else if (!holder.agentId) segment = { kind: "waiting", agentId: null, userId: null, reason: "No one assigned" };
    else segment = { kind: "queued", agentId: holder.agentId, userId: null, reason: null };

    const last = segments[segments.length - 1];
    if (last && last.kind === segment.kind && last.agentId === segment.agentId && last.userId === segment.userId && last.reason === segment.reason) {
      last.to = toIso(to);
      last.ms = ms(last.to) - ms(last.from);
    } else {
      segments.push({ ...segment, from: toIso(from), to: toIso(to), ms: to - from });
    }
  }

  const tail = segments[segments.length - 1];
  if (open && tail?.kind === "waiting" && input.currentReason) tail.reason = input.currentReason;

  const workingMsByAgent: Record<string, number> = {};
  let waitingMs = 0;
  let longestWait: HandoffTimeline["summary"]["longestWait"] = null;
  let handoffs = 0;
  let lastAgent: string | null = null;
  for (const segment of segments) {
    if (segment.kind === "working" && segment.agentId) {
      workingMsByAgent[segment.agentId] = (workingMsByAgent[segment.agentId] ?? 0) + segment.ms;
    } else {
      waitingMs += segment.ms;
      if (!longestWait || segment.ms > longestWait.ms) longestWait = { reason: segment.reason ?? "Waiting to start", ms: segment.ms };
    }
    if (segment.agentId) {
      if (lastAgent && lastAgent !== segment.agentId) handoffs += 1;
      lastAgent = segment.agentId;
    }
  }

  return {
    start: toIso(start),
    end: toIso(end),
    open,
    segments,
    runs: runs
      .filter((run) => ms(run.startedAt!) >= start && ms(run.startedAt!) <= end)
      .map((run) => ({ runId: run.runId, agentId: run.agentId, status: run.status, at: run.startedAt! })),
    summary: { totalMs: end - start, handoffs, workingMsByAgent, waitingMs, longestWait },
  };
}
