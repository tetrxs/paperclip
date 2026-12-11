import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { Link } from "@/lib/router";
import { agentsApi } from "../api/agents";
import { agentUpdatesApi } from "../api/agentUpdates";
import { attentionApi } from "../api/attention";
import { dashboardApi } from "../api/dashboard";
import { issuesApi } from "../api/issues";
import { StatusIcon } from "../components/StatusIcon";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "../components/ui/dropdown-menu";
import { useBreadcrumbs } from "../context/BreadcrumbContext";
import { useCompany } from "../context/CompanyContext";
import { companyProjectsQuery } from "../lib/company-projects-query";
import { coordinatorCardTitle } from "../lib/coordinator-attention";
import {
  DASHBOARD_PRESETS,
  dashboardLayout,
  dashboardPresetStorageKey,
  finishedThisWeek,
  projectProgress,
  type DashboardLayout,
  type DashboardPreset,
  type DashboardSectionId,
  type ProjectProgress,
} from "../lib/dashboard-layout";
import { queryKeys } from "../lib/queryKeys";
import { cn, formatCents, issueUrl } from "../lib/utils";

export interface DashboardTaskRow {
  id: string;
  identifier: string | null;
  title: string;
  agentName: string | null;
  href: string;
  status: string;
  reason?: string;
}

export interface WorkDashboardData {
  needsYou: { count: number; items: { id: string; title: string; href: string }[] };
  running: DashboardTaskRow[];
  finished: { count: number; items: DashboardTaskRow[]; agentResults: number };
  stuck: DashboardTaskRow[];
  projects: ProjectProgress[];
  costs: { monthSpendCents: number; monthBudgetCents: number };
}

const LIST_LIMIT = 5;
/** Order of the segments in a project's bar: finished work first, trouble last. */
const BAR_STATUSES = ["done", "in_review", "in_progress", "todo", "backlog", "blocked"];

function Section({ id, title, count, link, wide = false, children }: {
  id: DashboardSectionId;
  title: string;
  count?: number;
  link?: { to: string; label: string };
  wide?: boolean;
  children: ReactNode;
}) {
  return <Card elevation="low" data-dashboard-section={id} className={cn("min-w-0 gap-3 px-5 py-5", wide && "lg:col-span-2")}>
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
      {link ? <Link to={link.to} className="text-xs text-muted-foreground hover:text-foreground">{link.label}</Link> : null}
    </div>
    {count !== undefined ? <p className="text-3xl font-semibold tracking-tight tabular-nums" data-dashboard-count>{count}</p> : null}
    {children}
  </Card>;
}

function TaskList({ rows, empty }: { rows: readonly DashboardTaskRow[]; empty: string }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return <ul className="flex flex-col gap-1">
    {rows.map(row => <li key={row.id}>
      <Link to={row.href} className="flex min-w-0 items-center gap-2 rounded-md px-1 py-1 text-sm hover:bg-accent/50">
        <StatusIcon status={row.status} size="sm" />
        <span className="min-w-0 flex-1 truncate">{row.title}</span>
        <span className="shrink-0 text-xs text-muted-foreground">{row.reason ?? row.agentName ?? row.identifier}</span>
      </Link>
    </li>)}
  </ul>;
}

function ProjectBar({ project }: { project: ProjectProgress }) {
  return <Link to={`/projects/${project.id}`} data-project-progress={project.id} className="flex flex-col gap-1.5 rounded-md px-1 py-1 hover:bg-accent/50">
    <span className="flex items-baseline justify-between gap-3 text-sm">
      <span className="truncate">{project.name}</span>
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{project.done} of {project.total} done</span>
    </span>
    <span className="flex h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
      {BAR_STATUSES.filter(status => project.byStatus[status]).map(status => <span key={status}
        className="h-full" style={{ width: `${(project.byStatus[status]! / project.total) * 100}%`, background: `var(--status-task-icon-${status})` }} />)}
    </span>
  </Link>;
}

function plural(count: number, [one, many]: [string, string]) {
  return count === 1 ? one : many;
}

/** The fixed dashboard (M8): the same six questions for any kind of work. */
export function WorkDashboardView({ layout, data, onPresetChange }: {
  layout: DashboardLayout;
  data: WorkDashboardData;
  onPresetChange: (preset: DashboardPreset) => void;
}) {
  const output = layout.words.output;
  const sections: Record<DashboardSectionId, ReactNode> = {
    needsYou: <Section key="needsYou" id="needsYou" title="Needs you" count={data.needsYou.count} link={{ to: "/decisions", label: "Open Inbox" }} wide>
      {data.needsYou.items.length
        ? <ul className="flex flex-col gap-1">{data.needsYou.items.map(item => <li key={item.id}>
            <Link to={item.href} className="block truncate rounded-md px-1 py-1 text-sm hover:bg-accent/50">{item.title}</Link>
          </li>)}</ul>
        : <p className="text-sm text-muted-foreground">Nothing is waiting on you.</p>}
    </Section>,
    running: <Section key="running" id="running" title="Running now" count={data.running.length} link={{ to: "/issues", label: "All tasks" }}>
      <TaskList rows={data.running.slice(0, LIST_LIMIT)} empty="No agent is working right now." />
    </Section>,
    finished: <Section key="finished" id="finished" title={`Finished this week · ${plural(data.finished.count, output)}`} count={data.finished.count}>
      <TaskList rows={data.finished.items.slice(0, LIST_LIMIT)} empty={`No ${output[1]} finished this week.`} />
      {data.finished.agentResults ? <p className="text-xs text-muted-foreground">{data.finished.agentResults} results reported by agents</p> : null}
    </Section>,
    stuck: <Section key="stuck" id="stuck" title="Stuck" count={data.stuck.length}>
      <TaskList rows={data.stuck.slice(0, LIST_LIMIT)} empty="Nothing is stuck." />
    </Section>,
    projects: <Section key="projects" id="projects" title="Projects" link={{ to: "/projects", label: "All projects" }} wide>
      {data.projects.length
        ? <div className="grid gap-2 md:grid-cols-2">{data.projects.map(project => <ProjectBar key={project.id} project={project} />)}</div>
        : <p className="text-sm text-muted-foreground">No project has tasks yet.</p>}
    </Section>,
    costs: <Section key="costs" id="costs" title="Costs this month" link={{ to: "/costs", label: "Details" }}>
      <p className="text-3xl font-semibold tracking-tight tabular-nums">{formatCents(data.costs.monthSpendCents)}</p>
      <p className="text-sm text-muted-foreground">{data.costs.monthBudgetCents > 0 ? `of ${formatCents(data.costs.monthBudgetCents)} budget` : "No monthly budget set"}</p>
    </Section>,
  };

  return <div className="flex min-w-0 flex-col gap-4" data-work-dashboard={layout.preset}>
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <h1 className="text-2xl font-medium">Dashboard</h1>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="max-w-full min-w-0" data-dashboard-preset-menu><span className="truncate">{layout.label}</span><ChevronDown className="size-4 shrink-0" /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" collisionPadding={8}>
          <DropdownMenuLabel>Way of working</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={layout.preset} onValueChange={value => onPresetChange(value as DashboardPreset)}>
            {DASHBOARD_PRESETS.map(preset => <DropdownMenuRadioItem key={preset} value={preset}>{dashboardLayout(preset).label}</DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
    {/* Dense flow lets a half-width card fill the gap before a full-width one. */}
    <div className="grid min-w-0 gap-4 lg:grid-flow-row-dense lg:grid-cols-2">{layout.sections.map(id => sections[id])}</div>
  </div>;
}

function readPreset(companyId: string | null): DashboardPreset {
  if (!companyId) return "overview";
  try { return dashboardLayout(localStorage.getItem(dashboardPresetStorageKey(companyId))).preset; } catch { return "overview"; }
}

export function WorkDashboard() {
  const { selectedCompanyId } = useCompany();
  const { setBreadcrumbs } = useBreadcrumbs();
  const companyId = selectedCompanyId!;
  const [preset, setPreset] = useState<DashboardPreset>(() => readPreset(selectedCompanyId));
  useEffect(() => setPreset(readPreset(selectedCompanyId)), [selectedCompanyId]);
  useEffect(() => setBreadcrumbs([{ label: "Dashboard" }]), [setBreadcrumbs]);

  const enabled = !!selectedCompanyId;
  const summary = useQuery({ queryKey: [...queryKeys.attention(companyId), "summary"], queryFn: () => attentionApi.summary(companyId), enabled });
  const feed = useQuery({ queryKey: [...queryKeys.attention(companyId), "dashboard-top"], queryFn: () => attentionApi.list(companyId, { view: "mine", limit: 3 }), enabled });
  const issues = useQuery({ queryKey: [...queryKeys.issues.list(companyId), "work-dashboard"], queryFn: ({ signal }) => issuesApi.listCompact(companyId, {}, { signal }), enabled });
  const agents = useQuery({ queryKey: queryKeys.agents.list(companyId), queryFn: () => agentsApi.list(companyId), enabled });
  const projects = useQuery({ ...companyProjectsQuery(companyId), enabled });
  const costs = useQuery({ queryKey: queryKeys.dashboard(companyId), queryFn: () => dashboardApi.summary(companyId), enabled });
  const updates = useQuery({ queryKey: queryKeys.agentUpdates(companyId), queryFn: () => agentUpdatesApi.list(companyId), enabled });

  const data = useMemo<WorkDashboardData>(() => {
    const agentName = new Map((agents.data ?? []).map(agent => [agent.id, agent.name]));
    const rows = issues.data ?? [];
    const toRow = (issue: (typeof rows)[number], reason?: string): DashboardTaskRow => ({
      id: issue.id, identifier: issue.identifier ?? null, title: issue.title, status: issue.status,
      agentName: issue.assigneeAgentId ? agentName.get(issue.assigneeAgentId) ?? null : null,
      href: issueUrl(issue), reason,
    });
    const recent = (a: { updatedAt?: Date | string | null }, b: { updatedAt?: Date | string | null }) =>
      new Date(b.updatedAt ?? 0).getTime() - new Date(a.updatedAt ?? 0).getTime();
    const finished = finishedThisWeek(rows).sort((a, b) => new Date(b.completedAt!).getTime() - new Date(a.completedAt!).getTime());
    const items = (feed.data?.items ?? []).slice(0, 3).map(item => ({
      id: item.id, title: coordinatorCardTitle(item), href: "/decisions",
    }));
    return {
      needsYou: { count: summary.data?.deskBadgeCount ?? 0, items },
      running: rows.filter(issue => issue.status === "in_progress").sort(recent).map(issue => toRow(issue)),
      finished: { count: finished.length, items: finished.map(issue => toRow(issue)), agentResults: (updates.data ?? []).filter(update => update.kind === "result").length },
      stuck: rows.filter(issue => issue.status === "blocked").sort(recent).map(issue => {
        const blocker = issue.blockedBy?.[0];
        return toRow(issue, blocker ? `Waiting on ${blocker.identifier ?? blocker.title}` : undefined);
      }),
      projects: projectProgress(projects.data ?? [], rows),
      costs: { monthSpendCents: costs.data?.costs.monthSpendCents ?? 0, monthBudgetCents: costs.data?.costs.monthBudgetCents ?? 0 },
    };
  }, [agents.data, issues.data, feed.data, summary.data, updates.data, projects.data, costs.data]);

  const choosePreset = (next: DashboardPreset) => {
    setPreset(next);
    try { localStorage.setItem(dashboardPresetStorageKey(companyId), next); } catch { /* private mode: keep it for this visit */ }
  };

  if (!selectedCompanyId) return null;
  return <WorkDashboardView layout={dashboardLayout(preset)} data={data} onPresetChange={choosePreset} />;
}
