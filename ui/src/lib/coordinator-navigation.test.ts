import { describe, expect, it } from "vitest";
import { approvalsListTarget, coordinatorMoreDestinations, coordinatorPrimaryDestinations } from "./coordinator-navigation";

describe("coordinator navigation", () => {
  it("shows exactly Dashboard, Tasks and Inbox at the top", () => {
    expect(coordinatorPrimaryDestinations({ responsibilitiesHome: false }).map((item) => [item.label, item.to]))
      .toEqual([["Dashboard", "/dashboard"], ["Tasks", "/issues"], ["Inbox", "/decisions"]]);
  });

  it("keeps Dashboard on the fixed dashboard and parks agent dashboards under More", () => {
    expect(coordinatorPrimaryDestinations({ responsibilitiesHome: true })[0]).toMatchObject({ label: "Dashboard", to: "/dashboard" });
    const more = (on: boolean) => coordinatorMoreDestinations({ responsibilitiesHome: on, cases: false }).flat();
    expect(more(true)).toContainEqual(expect.objectContaining({ label: "Agent dashboards", to: "/responsibilities" }));
    expect(more(false).map((item) => item.label)).not.toContain("Agent dashboards");
  });

  it("keeps Chat, agents and the control room under More, without the top entries", () => {
    const labels = coordinatorMoreDestinations({ responsibilitiesHome: false, cases: false }).flat().map((item) => item.label);
    expect(labels).toEqual(expect.arrayContaining(["Chat", "Agents", "Control room", "Projects", "Settings"]));
    expect(labels).not.toContain("Dashboard");
    expect(labels).not.toContain("Tasks");
    expect(labels).not.toContain("Inbox");
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("adds Cases to More only when cases are enabled", () => {
    const labels = (cases: boolean) => coordinatorMoreDestinations({ responsibilitiesHome: false, cases }).flat().map((item) => item.label);
    expect(labels(false)).not.toContain("Cases");
    expect(labels(true)).toContain("Cases");
  });

  it("sends the approval lists to the Inbox in the coordinator, and keeps them in the classic workspace", () => {
    expect(approvalsListTarget({ coordinator: true })).toBe("/decisions");
    expect(approvalsListTarget({ coordinator: false })).toBeNull();
  });
});
