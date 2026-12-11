/**
 * The fixed work dashboard (M8). A preset only orders and shows sections and
 * picks the words; the data is the same for every kind of work.
 */
export type DashboardSectionId = "needsYou" | "running" | "finished" | "stuck" | "projects" | "costs";
export type DashboardPreset = "overview" | "content" | "admin" | "software";

export interface DashboardWords {
  /** What one finished piece of work is called, singular and plural. */
  output: [string, string];
}

export interface DashboardLayout {
  preset: DashboardPreset;
  label: string;
  sections: DashboardSectionId[];
  words: DashboardWords;
}

export const DASHBOARD_PRESETS: DashboardPreset[] = ["overview", "content", "admin", "software"];

const LAYOUTS: Record<DashboardPreset, Omit<DashboardLayout, "preset">> = {
  overview: { label: "Overview", sections: ["needsYou", "running", "finished", "stuck", "projects", "costs"], words: { output: ["task", "tasks"] } },
  content: { label: "Content and social media", sections: ["needsYou", "finished", "running", "projects", "stuck", "costs"], words: { output: ["post", "posts"] } },
  admin: { label: "Administration and accounting", sections: ["needsYou", "stuck", "finished", "running", "projects", "costs"], words: { output: ["item", "items"] } },
  software: { label: "Software", sections: ["needsYou", "running", "stuck", "finished", "projects", "costs"], words: { output: ["change", "changes"] } },
};

export function isDashboardPreset(value: unknown): value is DashboardPreset {
  return typeof value === "string" && (DASHBOARD_PRESETS as string[]).includes(value);
}

export function dashboardLayout(preset: unknown): DashboardLayout {
  const key = isDashboardPreset(preset) ? preset : "overview";
  return { preset: key, ...LAYOUTS[key] };
}

export function dashboardPresetStorageKey(companyId: string) {
  return `paperclip.dashboardPreset.${companyId}`;
}

const WEEK_MS = 7 * 86_400_000;

export function finishedThisWeek<T extends { status: string; completedAt?: Date | string | null }>(issues: readonly T[], now = Date.now()): T[] {
  return issues.filter((issue) => issue.status === "done" && issue.completedAt && new Date(issue.completedAt).getTime() >= now - WEEK_MS);
}

export interface ProjectProgress {
  id: string;
  name: string;
  total: number;
  done: number;
  byStatus: Record<string, number>;
}

/** Each project's tasks by status for the progress bar; cancelled tasks do not count. */
export function projectProgress(
  projects: readonly { id: string; name: string }[],
  issues: readonly { projectId?: string | null; status: string }[],
): ProjectProgress[] {
  const rows = new Map(projects.map((project) => [project.id, { id: project.id, name: project.name, total: 0, done: 0, byStatus: {} as Record<string, number> }]));
  for (const issue of issues) {
    const row = issue.projectId ? rows.get(issue.projectId) : undefined;
    if (!row || issue.status === "cancelled") continue;
    row.total++;
    if (issue.status === "done") row.done++;
    row.byStatus[issue.status] = (row.byStatus[issue.status] ?? 0) + 1;
  }
  return [...rows.values()].filter((row) => row.total > 0).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}
