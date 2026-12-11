// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ControlRoomGrid } from "./ControlRoomTile";
import type { ControlRoomTile as Tile } from "../lib/control-room";

vi.mock("@/lib/router", () => ({
  Link: ({ to, children, disableIssueQuicklook: _ignored, ...props }: { to: string; children: React.ReactNode; disableIssueQuicklook?: boolean } & React.ComponentProps<"a">) => (
    <a href={to} {...props}>{children}</a>
  ),
}));

const tile = (overrides: Partial<Tile>): Tile => ({
  agentId: "a1",
  name: "Mia",
  title: "Social Media",
  appearance: null,
  state: "idle",
  detail: null,
  task: null,
  step: null,
  costCents: 0,
  pendingApprovals: 0,
  ...overrides,
});

describe("ControlRoomGrid", () => {
  it("renders one tile per agent with state, task, step, cost and approvals", () => {
    document.body.innerHTML = renderToStaticMarkup(
        <ControlRoomGrid
          tiles={[
            tile({
              state: "working",
              task: { id: "i1", identifier: "LAB-7", title: "Post zur Messe" },
              detail: "Write · posts/messe.md",
              costCents: 91,
              pendingApprovals: 2,
            }),
            tile({ agentId: "a2", name: "Paul", state: "paused", detail: "Paused" }),
          ]}
        />,
    );
    const mia = document.querySelector('[data-agent-id="a1"]') as HTMLElement;
    expect(mia.getAttribute("data-state")).toBe("working");
    expect(mia.textContent).toContain("Working");
    expect(mia.textContent).toContain("LAB-7");
    expect(mia.textContent).toContain("Post zur Messe");
    expect(mia.textContent).toContain("Write · posts/messe.md");
    expect(mia.textContent).toContain("$0.91");
    expect(mia.textContent).toContain("2 approvals");
    expect(mia.querySelector("a")?.getAttribute("href")).toBe("/issues/LAB-7");
    const paul = document.querySelector('[data-agent-id="a2"]') as HTMLElement;
    expect(paul.getAttribute("data-state")).toBe("paused");
    expect(paul.textContent).toContain("Paused");
    expect(paul.textContent).toContain("$0.00");
    expect(paul.textContent).not.toMatch(/approval/i);
  });
});
