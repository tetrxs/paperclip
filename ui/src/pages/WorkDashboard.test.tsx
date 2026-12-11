// @vitest-environment jsdom

import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { dashboardLayout } from "../lib/dashboard-layout";
import { WorkDashboardView, type WorkDashboardData } from "./WorkDashboard";

vi.mock("@/lib/router", async () => ({ Link: (await import("react-router-dom")).Link }));

const data: WorkDashboardData = {
  needsYou: { count: 4, items: [{ id: "a1", title: "Approve the invoice run", href: "/decisions" }] },
  running: [{ id: "i1", identifier: "LAB-1", title: "Write the weekly post", agentName: "Lena", href: "/issues/LAB-1", status: "in_progress" }],
  finished: { count: 3, items: [{ id: "i2", identifier: "LAB-2", title: "Book December invoices", agentName: "Paul", href: "/issues/LAB-2", status: "done" }], agentResults: 2 },
  stuck: [{ id: "i3", identifier: "LAB-3", title: "Publish on Instagram", agentName: null, href: "/issues/LAB-3", status: "blocked", reason: "Waiting on LAB-9" }],
  projects: [{ id: "p1", name: "Social Media", total: 4, done: 2, byStatus: { done: 2, in_progress: 1, blocked: 1 } }],
  costs: { monthSpendCents: 444, monthBudgetCents: 0 },
};

function render(preset: string) {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(<MemoryRouter>
    <WorkDashboardView layout={dashboardLayout(preset)} data={data} onPresetChange={() => {}} />
  </MemoryRouter>);
  return container;
}

const count = (root: HTMLElement, id: string) =>
  root.querySelector(`[data-dashboard-section="${id}"] [data-dashboard-count]`)?.textContent;

describe("WorkDashboardView", () => {
  it("answers the four questions with their numbers", () => {
    const root = render("overview");
    expect(count(root, "needsYou")).toBe("4");
    expect(count(root, "running")).toBe("1");
    expect(count(root, "finished")).toBe("3");
    expect(count(root, "stuck")).toBe("1");
    expect(root.textContent).toContain("Approve the invoice run");
    expect(root.textContent).toContain("Waiting on LAB-9");
    expect(root.textContent).toContain("2 results reported by agents");
  });

  it("orders the sections by the preset and uses its words", () => {
    const root = render("content");
    const order = Array.from(root.querySelectorAll("[data-dashboard-section]"), el => el.getAttribute("data-dashboard-section"));
    expect(order).toEqual(dashboardLayout("content").sections);
    expect(root.querySelector('[data-dashboard-section="finished"]')?.textContent).toContain("posts");
  });

  it("draws each project's progress in board status colours", () => {
    const root = render("overview");
    const bar = root.querySelector('[data-dashboard-section="projects"] [data-project-progress="p1"]')!;
    expect(bar.textContent).toContain("Social Media");
    expect(bar.textContent).toContain("2 of 4 done");
    expect(bar.innerHTML).toContain("--status-task-icon-blocked");
  });
});
