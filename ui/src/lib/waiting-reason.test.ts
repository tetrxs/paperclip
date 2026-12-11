import { describe, expect, it } from "vitest";
import type { IssueWaitingReason } from "@paperclipai/shared";
import { waitingReasonView } from "./waiting-reason";

const reason = (over: Partial<IssueWaitingReason>): IssueWaitingReason => ({
  issueId: "i1", kind: "unassigned", since: null, until: null, ...over,
});
const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

describe("waitingReasonView", () => {
  it("says who must act and links to the cause", () => {
    expect(waitingReasonView(reason({ kind: "approval", approvalId: "ap1", approvalTitle: "Post?" })))
      .toEqual({ text: "Waiting for approval: Post?", href: "/approvals/ap1", tone: "person" });
    expect(waitingReasonView(reason({ kind: "approval", approvalId: "ap1", approvalTitle: null })).text).toBe("Waiting for approval");
    expect(waitingReasonView(reason({ kind: "question" }))).toMatchObject({ text: "Waiting for your answer", tone: "person" });
    expect(waitingReasonView(reason({ kind: "blocker", relatedIssueIdentifier: "LAB-5" })))
      .toEqual({ text: "Blocked by LAB-5", href: "/issues/LAB-5", tone: "task" });
    expect(waitingReasonView(reason({ kind: "subtask", openSubtasks: 1, relatedIssueIdentifier: "LAB-7" })))
      .toEqual({ text: "Waiting for 1 subtask", href: "/issues/LAB-7", tone: "task" });
    expect(waitingReasonView(reason({ kind: "subtask", openSubtasks: 3, relatedIssueIdentifier: "LAB-7" })).text).toBe("Waiting for 3 subtasks");
  });

  it("names paused agents, budgets and missing owners as things a person fixes", () => {
    expect(waitingReasonView(reason({ kind: "agent_paused", agentId: "a1", agentName: "Paul" })))
      .toEqual({ text: "Paul is paused", href: "/agents/a1", tone: "person" });
    expect(waitingReasonView(reason({ kind: "budget", agentId: "a1", agentName: "Paul" })).text).toBe("Budget used up: Paul is paused");
    expect(waitingReasonView(reason({ kind: "unassigned" }))).toMatchObject({ text: "No one assigned", tone: "person" });
  });

  it("gives the time a wait ends by itself", () => {
    const at = "2026-12-11T12:05:00Z";
    expect(waitingReasonView(reason({ kind: "retry", until: at }))).toEqual({ text: `Retrying at ${time(at)}`, href: null, tone: "time" });
    expect(waitingReasonView(reason({ kind: "retry", until: null })).text).toBe("Retry scheduled");
    expect(waitingReasonView(reason({ kind: "run_failed", agentName: "Emil" }))).toEqual({ text: "Emil's last run failed", href: null, tone: "person" });
    expect(waitingReasonView(reason({ kind: "monitor", until: at })).text).toBe(`Next check at ${time(at)}`);
  });

  it("quotes what a blocked task needs and falls back to plain words", () => {
    expect(waitingReasonView(reason({ kind: "blocked", action: "Zugang freigeben", owner: "board" })))
      .toEqual({ text: "Blocked: Zugang freigeben", href: null, tone: "person" });
    expect(waitingReasonView(reason({ kind: "blocked", action: "Zugang freigeben", owner: "agent" })).tone).toBe("task");
    expect(waitingReasonView(reason({ kind: "blocked", action: null })).text).toBe("Blocked, no reason given");
    expect(waitingReasonView(reason({ kind: "review" })).text).toBe("Waiting for review");
    expect(waitingReasonView(reason({ kind: "queued", agentName: "Mia" })).text).toBe("Queued for Mia");
  });
});
