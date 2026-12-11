// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Issue } from "@paperclipai/shared";
import { KanbanBoard } from "./KanbanBoard";

vi.mock("@/lib/router", () => ({
  Link: ({ to, children, disableIssueQuicklook: _ignored, ...props }: { to: string; children: React.ReactNode; disableIssueQuicklook?: boolean } & React.ComponentProps<"a">) => (
    <a href={to} {...props}>{children}</a>
  ),
  useLocation: () => ({ pathname: "/LAB/issues", search: "", hash: "", state: null }),
}));

function issue(id: string, overrides: Partial<Issue> = {}): Issue {
  return {
    id,
    identifier: `LAB-${id}`,
    title: `Task ${id}`,
    status: "in_progress",
    priority: "medium",
    assigneeAgentId: "agent-mia",
    ...overrides,
  } as Issue;
}

const agents = [{ id: "agent-mia", name: "Mia", appearance: { schemaVersion: 1 as const, characterVersion: "cap-v1" as const, paletteId: "coral-mint" as const } }];

describe("KanbanBoard live status", () => {
  it("shows the live dot in the assignee's accent and the current step", () => {
    const html = renderToStaticMarkup(
      <KanbanBoard
        issues={[issue("1")]}
        agents={agents}
        liveIssueIds={new Set(["1"])}
        liveSteps={new Map([["1", { text: "Running a command · pnpm test", family: "terminal" as const }]])}
        onUpdateIssue={() => {}}
      />,
    );
    expect(html).toContain("Running a command · pnpm test");
    expect(html).toContain("background-color:var(--agent-accent-coral-mint)");
    expect(html).toContain("motion-safe:animate-pulse");
    expect(html).not.toMatch(/(^|\s)animate-pulse/);
  });

  it("shows neither dot nor step once the run is over", () => {
    const html = renderToStaticMarkup(
      <KanbanBoard
        issues={[issue("1", { status: "done" })]}
        agents={agents}
        liveIssueIds={new Set()}
        liveSteps={new Map([["1", { text: "Running a command · pnpm test", family: "terminal" as const }]])}
        onUpdateIssue={() => {}}
      />,
    );
    expect(html).not.toContain("pnpm test");
    expect(html).not.toContain("animate-pulse");
  });
});

describe("KanbanBoard cost", () => {
  it("shows the task's cost on the card", () => {
    const html = renderToStaticMarkup(
      <KanbanBoard issues={[issue("1", { status: "done" })]} agents={agents} costCentsByIssue={new Map([["1", 42]])} onUpdateIssue={() => {}} />,
    );
    expect(html).toContain("$0.42");
  });

  it("shows nothing instead of $0.00 when no cost is known", () => {
    const html = renderToStaticMarkup(
      <KanbanBoard issues={[issue("1", { status: "done" })]} agents={agents} costCentsByIssue={new Map()} onUpdateIssue={() => {}} />,
    );
    expect(html).not.toContain("$");
  });
});

describe("KanbanBoard outcome summary", () => {
  it("shows what the task produced in one footer line", () => {
    const outcome = {
      issueId: "1",
      documents: 3,
      attachments: { images: 2, videos: 0, other: 0 },
      workProducts: { pull_request: 1 },
      changes: { changedFiles: 4, additions: 120, deletions: 30 },
    };
    const html = renderToStaticMarkup(
      <KanbanBoard issues={[issue("1", { status: "done" })]} agents={agents} outcomesByIssue={new Map([["1", outcome]])} onUpdateIssue={() => {}} />,
    );
    expect(html).toContain("data-outcome-summary");
    expect(html).toContain("3 docs · 2 images · 1 PR · 4 files +120 −30");
  });

  it("leaves the footer out when nothing was produced", () => {
    const html = renderToStaticMarkup(
      <KanbanBoard issues={[issue("1", { status: "done" })]} agents={agents} outcomesByIssue={new Map()} onUpdateIssue={() => {}} />,
    );
    expect(html).not.toContain("data-outcome-summary");
  });
});
