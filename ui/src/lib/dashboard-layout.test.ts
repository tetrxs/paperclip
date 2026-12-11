import { describe, expect, it } from "vitest";
import { DASHBOARD_PRESETS, dashboardLayout, dashboardPresetStorageKey, finishedThisWeek, projectProgress } from "./dashboard-layout";

describe("work dashboard layout", () => {
  it("shows all six sections in every preset, with what needs you first", () => {
    for (const preset of DASHBOARD_PRESETS) {
      const layout = dashboardLayout(preset);
      expect(layout.sections[0]).toBe("needsYou");
      expect([...layout.sections].sort()).toEqual(["costs", "finished", "needsYou", "projects", "running", "stuck"]);
    }
  });

  it("falls back to the overview for an unknown or missing preset", () => {
    expect(dashboardLayout("nonsense").preset).toBe("overview");
    expect(dashboardLayout(null).preset).toBe("overview");
  });

  it("uses the words of the kind of work", () => {
    expect(dashboardLayout("content").words.output).toEqual(["post", "posts"]);
    expect(dashboardLayout("admin").sections.indexOf("stuck")).toBeLessThan(dashboardLayout("admin").sections.indexOf("running"));
  });

  it("keeps the preset per company in the browser", () => {
    expect(dashboardPresetStorageKey("c1")).toBe("paperclip.dashboardPreset.c1");
  });

  it("counts tasks finished in the last seven days", () => {
    const now = Date.parse("2026-12-11T12:00:00Z");
    const issues = [
      { status: "done", completedAt: "2026-12-10T12:00:00Z" },
      { status: "done", completedAt: "2026-12-01T12:00:00Z" },
      { status: "done", completedAt: null },
      { status: "todo", completedAt: "2026-12-10T12:00:00Z" },
    ];
    expect(finishedThisWeek(issues, now)).toHaveLength(1);
  });

  it("sums each project's tasks by status, without cancelled ones, biggest first", () => {
    const rows = projectProgress(
      [{ id: "p1", name: "Social Media" }, { id: "p2", name: "Buchhaltung" }, { id: "p3", name: "Empty" }],
      [
        { projectId: "p1", status: "done" }, { projectId: "p1", status: "in_progress" }, { projectId: "p1", status: "cancelled" },
        { projectId: "p2", status: "done" }, { projectId: "p2", status: "done" }, { projectId: "p2", status: "blocked" },
        { projectId: null, status: "todo" },
      ],
    );
    expect(rows.map((row) => [row.name, row.total, row.done])).toEqual([["Buchhaltung", 3, 2], ["Social Media", 2, 1]]);
    expect(rows[0]!.byStatus).toEqual({ done: 2, blocked: 1 });
  });
});
