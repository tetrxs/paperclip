import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Maximize2, Minimize2, MonitorDot } from "lucide-react";
import { agentsApi } from "@/api/agents";
import { approvalsApi } from "@/api/approvals";
import { costsApi } from "@/api/costs";
import { heartbeatsApi } from "@/api/heartbeats";
import { issuesApi } from "@/api/issues";
import { EmptyState } from "@/components/EmptyState";
import { ControlRoomGrid } from "@/components/ControlRoomTile";
import { Button } from "@/components/ui/button";
import { useBreadcrumbs } from "@/context/BreadcrumbContext";
import { useCompany } from "@/context/CompanyContext";
import { useBoardLiveSteps } from "@/hooks/useBoardLiveSteps";
import { usePublishSharedQueryData, useSharedPollingQuery } from "@/hooks/useSharedPolling";
import { useWaitingReasons } from "@/hooks/useWaitingReasons";
import { buildControlRoomTiles, summarizeControlRoom, type ControlRoomState } from "@/lib/control-room";
import { queryKeys } from "@/lib/queryKeys";
import { cn } from "@/lib/utils";

const OPEN_STATUSES = "todo,in_progress,blocked,in_review";
const OPEN_ISSUE_LIMIT = 200;

function startOfToday(): string {
  const day = new Date();
  day.setHours(0, 0, 0, 0);
  return day.toISOString();
}

const SUMMARY_ORDER: ControlRoomState[] = ["working", "waiting", "error", "paused", "idle"];

/**
 * One tile per agent for a second screen: state, task, current step, cost today
 * and open approvals. Built from routes Paperclip already has; live events keep
 * every query fresh, so the page never needs a click.
 */
export function ControlRoom() {
  const { selectedCompanyId: companyId, companies } = useCompany();
  const { setBreadcrumbs } = useBreadcrumbs();
  const rootRef = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [from, setFrom] = useState(startOfToday);

  useEffect(() => setBreadcrumbs([{ label: "Control room" }]), [setBreadcrumbs]);
  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === rootRef.current && rootRef.current !== null);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  // "Today" moves on at midnight while the screen stays open.
  useEffect(() => {
    const timer = window.setInterval(() => setFrom((current) => (current === startOfToday() ? current : startOfToday())), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const enabled = !!companyId;
  const agents = useQuery({ queryKey: queryKeys.agents.list(companyId!), queryFn: () => agentsApi.list(companyId!), enabled });
  const sharedLiveRuns = useSharedPollingQuery({ companyId, resourceKey: "live-runs", queryKey: queryKeys.liveRuns(companyId!), enabled, refetchInterval: false, leaderOnly: true });
  const liveRuns = useQuery({ queryKey: queryKeys.liveRuns(companyId!), queryFn: () => heartbeatsApi.liveRunsForCompany(companyId!), enabled: sharedLiveRuns.enabled, refetchInterval: sharedLiveRuns.refetchInterval });
  usePublishSharedQueryData(sharedLiveRuns, liveRuns.data, liveRuns.dataUpdatedAt);
  const costs = useQuery({ queryKey: ["costs", companyId, "control-room-by-agent", from], queryFn: () => costsApi.byAgent(companyId!, from), enabled });
  const approvals = useQuery({ queryKey: queryKeys.approvals.list(companyId!, "pending"), queryFn: () => approvalsApi.list(companyId!, "pending"), enabled });
  const openIssues = useQuery({
    queryKey: [...queryKeys.issues.list(companyId!), "control-room-open"],
    queryFn: () => issuesApi.listCompact(companyId!, { status: OPEN_STATUSES, limit: OPEN_ISSUE_LIMIT, includeAgentCreatedTasks: true, includeRoutineExecutions: true }),
    enabled,
  });

  const agentIssues = useMemo(() => (openIssues.data ?? []).filter((issue) => issue.assigneeAgentId), [openIssues.data]);
  const refreshKey = (liveRuns.data ?? []).map((run) => `${run.id}:${run.status}`).sort().join(",");
  const waitingReasons = useWaitingReasons({ companyId, issueIds: agentIssues.map((issue) => issue.id), enabled, refreshKey });
  const liveSteps = useBoardLiveSteps({ companyId, liveRuns: liveRuns.data, enabled });

  const tiles = useMemo(() => buildControlRoomTiles({
    agents: agents.data ?? [],
    liveRuns: liveRuns.data ?? [],
    costsByAgent: (costs.data ?? []).map((row) => ({ agentId: row.agentId, costCents: row.costCents })),
    pendingApprovals: approvals.data ?? [],
    openIssues: agentIssues.map((issue) => ({
      id: issue.id,
      identifier: issue.identifier ?? null,
      title: issue.title,
      status: issue.status,
      assigneeAgentId: issue.assigneeAgentId ?? null,
      updatedAt: issue.updatedAt,
    })),
    waitingReasons,
    liveSteps,
  }), [agents.data, liveRuns.data, costs.data, approvals.data, agentIssues, waitingReasons, liveSteps]);
  const summary = summarizeControlRoom(tiles);

  if (!companyId) {
    return <EmptyState icon={MonitorDot} message={companies.length === 0 ? "Create an organization first." : "Select an organization."} />;
  }

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void rootRef.current?.requestFullscreen?.();
  };

  return (
    <div ref={rootRef} data-control-room="" className={cn("space-y-5", fullscreen && "overflow-auto bg-background p-8")}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className={cn("font-semibold text-foreground", fullscreen ? "text-3xl" : "text-2xl")}>Control room</h1>
          <p className={cn("mt-1 text-muted-foreground", fullscreen ? "text-lg" : "text-sm")} data-control-room-summary="">
            {SUMMARY_ORDER.filter((state) => summary[state] > 0).map((state) => `${summary[state]} ${state}`).join(" · ") || "No agents"}
            {" · "}today <span className="font-mono text-foreground">${(summary.costCents / 100).toFixed(2)}</span>
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={toggleFullscreen} aria-pressed={fullscreen}>
          {fullscreen ? <Minimize2 className="size-4" aria-hidden="true" /> : <Maximize2 className="size-4" aria-hidden="true" />}
          {fullscreen ? "Exit full screen" : "Full screen"}
        </Button>
      </div>
      {agents.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading agents…</p>
      ) : tiles.length === 0 ? (
        <EmptyState icon={MonitorDot} message="No agents yet." />
      ) : (
        <ControlRoomGrid tiles={tiles} large={fullscreen} />
      )}
    </div>
  );
}
