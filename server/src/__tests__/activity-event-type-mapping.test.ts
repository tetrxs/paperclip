import { describe, expect, it } from "vitest";
import { eventTypeForActivityAction } from "../services/activity-log.js";

describe("eventTypeForActivityAction", () => {
  it("passes plugin event names through and maps known aliases", () => {
    expect(eventTypeForActivityAction("issue.updated")).toBe("issue.updated");
    expect(eventTypeForActivityAction("issue.comment_added")).toBe("issue.comment.created");
    expect(eventTypeForActivityAction("issue.read_marked")).toBeNull();
  });

  it("publishes the recovery escalation that blocks a task as an issue update", () => {
    // Recovery sets the task to blocked here; listeners must see that status change.
    expect(eventTypeForActivityAction("issue.disposition_repair_escalated")).toBe("issue.updated");
  });

  it("publishes a new question card or other interaction on a task", () => {
    expect(eventTypeForActivityAction("issue.thread_interaction_created")).toBe("issue.interaction.created");
  });

  it("publishes pausing, resuming and terminating an agent as a status change", () => {
    // The chain check reacts to it: a paused owner leaves the tasks others wait on without a next actor.
    expect(eventTypeForActivityAction("agent.paused")).toBe("agent.status_changed");
    expect(eventTypeForActivityAction("agent.resumed")).toBe("agent.status_changed");
    expect(eventTypeForActivityAction("agent.terminated")).toBe("agent.status_changed");
  });
});
