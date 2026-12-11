import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { AgentAppearance } from "@paperclipai/shared";
import { activityApi } from "../api/activity";
import { agentsApi } from "../api/agents";
import { useWaitingReasons } from "../hooks/useWaitingReasons";
import { agentAccentColor } from "../lib/agent-accent";
import { buildHandoffTimeline, type HandoffSegment, type HandoffTimeline } from "../lib/handoff-timeline";
import { queryKeys } from "../lib/queryKeys";
import { cn } from "../lib/utils";
import { waitingReasonView } from "../lib/waiting-reason";

type TimelineAgent = { id: string; name: string; appearance?: AgentAppearance | null };

/** "<1s", "9s", "4m 10s", "2h 5m", "3d 4h". */
export function formatSpan(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  if (seconds < 1) return "<1s";
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const percent = (part: number, total: number) => `${Number(((part / Math.max(total, 1)) * 100).toFixed(3))}%`;

function holderName(segment: HandoffSegment, agents: ReadonlyMap<string, TimelineAgent>): string {
  if (segment.agentId) return agents.get(segment.agentId)?.name ?? "Agent";
  if (segment.userId) return "Person";
  return "No one";
}

function kindLabel(segment: HandoffSegment): string {
  if (segment.kind === "working") return "Working";
  if (segment.kind === "queued") return "Not started yet";
  return segment.reason ?? "Waiting";
}

// Work in the agent's accent, queued time in a faint wash of it, waiting in neutral grey.
function segmentColor(segment: HandoffSegment, agents: ReadonlyMap<string, TimelineAgent>): string {
  if (segment.kind === "waiting") return "color-mix(in oklab, var(--muted-foreground) 35%, transparent)";
  const accent = agentAccentColor(segment.agentId ? agents.get(segment.agentId) ?? { id: segment.agentId } : null);
  return segment.kind === "working" ? accent : `color-mix(in oklab, ${accent} 30%, transparent)`;
}

export function HandoffTimelineView({
  timeline,
  agents,
  expanded,
  onToggle,
  className,
}: {
  timeline: HandoffTimeline;
  agents: readonly TimelineAgent[];
  expanded: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const byId = new Map(agents.map((agent) => [agent.id, agent]));
  const total = timeline.summary.totalMs;
  const start = Date.parse(timeline.start);
  const worked = Object.entries(timeline.summary.workingMsByAgent)
    .sort((a, b) => b[1] - a[1])
    .map(([agentId, ms]) => `${byId.get(agentId)?.name ?? "Agent"} ${formatSpan(ms)}`);
  const summary = [
    ...worked,
    timeline.summary.waitingMs > 0 ? `waited ${formatSpan(timeline.summary.waitingMs)}` : null,
  ].filter(Boolean).join(" · ");
  const longest = timeline.summary.longestWait && timeline.summary.longestWait.ms >= 1000 ? timeline.summary.longestWait : null;

  return (
    <section data-handoff-timeline="" aria-label="Who had this task when" className={cn("rounded-lg border border-border px-3 py-2", className)}>
      <button type="button" onClick={onToggle} aria-expanded={expanded} className="flex w-full min-w-0 items-center gap-3 text-left">
        {expanded ? <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /> : <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
        <div className="relative h-2.5 min-w-16 flex-1 basis-1/3">
          <div className="flex h-full w-full overflow-hidden rounded-full bg-muted">
            {timeline.segments.map((segment) => (
              <span
                key={`${segment.from}-${segment.kind}`}
                data-segment-kind={segment.kind}
                data-agent-id={segment.agentId ?? undefined}
                data-ms={segment.ms}
                data-reason={segment.reason ?? undefined}
                title={`${holderName(segment, byId)} · ${kindLabel(segment)} · ${formatSpan(segment.ms)} (${clock(segment.from)} to ${clock(segment.to)})`}
                className="h-full min-w-0.5"
                style={{ width: percent(segment.ms, total), backgroundColor: segmentColor(segment, byId) }}
              />
            ))}
          </div>
          {timeline.runs.map((run) => (
            <span
              key={run.runId}
              data-run-marker=""
              aria-hidden="true"
              className="absolute -top-0.5 size-1.5 -translate-x-1/2 rounded-full border border-background"
              style={{
                left: percent(Date.parse(run.at) - start, total),
                backgroundColor: run.status === "failed" || run.status === "timed_out" ? "var(--status-agent-error)" : "var(--foreground)",
              }}
            />
          ))}
        </div>
        <span className="min-w-0 shrink truncate text-xs text-muted-foreground">
          {summary || "No time recorded yet"}
          {longest ? ` · longest: ${longest.reason} ${formatSpan(longest.ms)}` : ""}
        </span>
      </button>
      {expanded && (
        <div data-handoff-details="" className="mt-3 space-y-2">
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-sm bg-foreground" aria-hidden="true" />Working (agent color)</span>
            <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-sm bg-foreground/30" aria-hidden="true" />Not started yet</span>
            <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-sm bg-muted-foreground/40" aria-hidden="true" />Waiting</span>
            <span>{timeline.summary.handoffs} handoff{timeline.summary.handoffs === 1 ? "" : "s"} · {formatSpan(total)} in total{timeline.open ? " so far" : ""}</span>
          </div>
          <ol className="max-h-40 space-y-1 overflow-y-auto text-sm">
            {timeline.segments.map((segment) => (
              <li key={`${segment.from}-${segment.kind}`} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
                <span className="font-mono text-xs text-muted-foreground">{clock(segment.from)}</span>
                <span className="flex min-w-0 items-center gap-2">
                  <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: segmentColor(segment, byId) }} aria-hidden="true" />
                  <span className="shrink-0 font-medium">{holderName(segment, byId)}</span>
                  <span className="truncate text-muted-foreground">{kindLabel(segment)}</span>
                </span>
                <span className="font-mono text-xs">{formatSpan(segment.ms)}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}

/**
 * The task's handoff bar above the chat. Reads the full activity and run list
 * under the same query keys the task page uses for its full history, so live
 * events refresh it and an expanded history costs nothing extra.
 */
export function HandoffTimelineSection({
  companyId,
  issueId,
  current,
  className,
}: {
  companyId: string;
  issueId: string;
  current: { status: string; assigneeAgentId: string | null; assigneeUserId: string | null; createdAt?: string | Date | null };
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const open = current.status !== "done" && current.status !== "cancelled";
  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => setNow(new Date()), 10_000);
    return () => window.clearInterval(timer);
  }, [open]);
  const activity = useQuery({ queryKey: queryKeys.issues.activity(issueId), queryFn: () => activityApi.forIssue(issueId) });
  const runs = useQuery({ queryKey: queryKeys.issues.runs(issueId), queryFn: () => activityApi.runsForIssue(issueId) });
  const agents = useQuery({ queryKey: queryKeys.agents.list(companyId), queryFn: () => agentsApi.list(companyId) });
  const reasons = useWaitingReasons({ companyId, issueIds: [issueId], enabled: open });
  const reason = reasons.get(issueId);
  const timeline = useMemo(() => {
    if (!activity.data || !runs.data) return null;
    return buildHandoffTimeline({
      issueId,
      activity: activity.data,
      runs: runs.data,
      current,
      now,
      currentReason: reason ? waitingReasonView(reason).text : null,
    });
  }, [issueId, activity.data, runs.data, current.status, current.assigneeAgentId, current.assigneeUserId, now, reason]);
  if (!timeline || timeline.segments.length === 0) return null;
  return (
    <HandoffTimelineView
      timeline={timeline}
      agents={agents.data ?? []}
      expanded={expanded}
      onToggle={() => setExpanded((value) => !value)}
      className={className}
    />
  );
}
