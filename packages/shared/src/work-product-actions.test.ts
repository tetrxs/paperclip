import { describe, expect, it } from "vitest";
import {
  WORK_PRODUCT_PENDING_ACTION_TTL_MS,
  buildWorkProductActionPrompt,
  workProductActions,
  workProductLastAction,
  workProductPendingAction,
  workProductScheduledAt,
} from "./work-product-actions.js";

const now = Date.parse("2026-12-11T12:00:00Z");
const pr = (metadata: Record<string, unknown>, status = "active") => ({ type: "pull_request", status, metadata });

describe("workProductActions", () => {
  it("offers merge on an open, non-draft pull request", () => {
    expect(workProductActions(pr({ state: "open", draft: false }), now)).toEqual([{ key: "merge", label: "Merge" }]);
  });

  it("offers nothing on a draft, merged or closed pull request", () => {
    expect(workProductActions(pr({ state: "draft", draft: true }), now)).toEqual([]);
    expect(workProductActions(pr({ state: "open", draft: true }), now)).toEqual([]);
    expect(workProductActions(pr({ state: "merged" }), now)).toEqual([]);
    expect(workProductActions(pr({ state: "closed" }), now)).toEqual([]);
  });

  it("reads actions an agent declared on any kind of result and drops invalid ones", () => {
    const post = {
      type: "artifact",
      status: "active",
      metadata: {
        kind: "scheduled_post",
        actions: [
          { key: "publish_now", label: "Publish now" },
          { key: "reschedule", label: "Reschedule", input: "note" },
          { key: "Bad Key", label: "x" },
          { key: "no_label" },
          { key: "publish_now", label: "Twice" },
          { key: "long", label: "x".repeat(41) },
          "nope",
        ],
      },
    };
    expect(workProductActions(post, now)).toEqual([
      { key: "publish_now", label: "Publish now" },
      { key: "reschedule", label: "Reschedule", input: "note" },
    ]);
  });

  it("offers nothing while an action is pending, and again once the request is stale", () => {
    const requestedAt = new Date(now - 60_000).toISOString();
    const pending = pr({ state: "open", pendingAction: { key: "merge", label: "Merge", requestedAt } });
    expect(workProductActions(pending, now)).toEqual([]);
    expect(workProductActions(pending, now + WORK_PRODUCT_PENDING_ACTION_TTL_MS)).toEqual([{ key: "merge", label: "Merge" }]);
  });

  it("offers nothing on an archived result", () => {
    expect(workProductActions(pr({ state: "open" }, "archived"), now)).toEqual([]);
  });
});

describe("work product action metadata", () => {
  it("reads a pending action only when it is well formed", () => {
    const requestedAt = new Date(now - 1000).toISOString();
    expect(workProductPendingAction({ pendingAction: { key: "merge", label: "Merge", requestedAt, agentId: "a1", note: "today" } }, now))
      .toEqual({ key: "merge", label: "Merge", requestedAt, agentId: "a1", note: "today" });
    expect(workProductPendingAction({ pendingAction: { key: "merge" } }, now)).toBeNull();
    expect(workProductPendingAction({ pendingAction: null }, now)).toBeNull();
    expect(workProductPendingAction(null, now)).toBeNull();
  });

  it("reads the last outcome and the scheduled time", () => {
    expect(workProductLastAction({ lastAction: { key: "merge", outcome: "failed", message: "Checks are red", at: "2026-12-11T12:00:00Z" } }))
      .toEqual({ key: "merge", outcome: "failed", message: "Checks are red", at: "2026-12-11T12:00:00Z" });
    expect(workProductLastAction({ lastAction: { key: "merge", outcome: "maybe" } })).toBeNull();
    expect(workProductScheduledAt({ scheduledAt: "2026-12-12T09:00:00Z" })).toBe("2026-12-12T09:00:00.000Z");
    expect(workProductScheduledAt({ scheduledAt: "tomorrow" })).toBeNull();
  });
});

describe("buildWorkProductActionPrompt", () => {
  it("tells the agent what was asked and how to report back", () => {
    const prompt = buildWorkProductActionPrompt({
      issueId: "i1",
      identifier: "LAB-7",
      workProductId: "w1",
      title: "Fix login redirect",
      url: "https://github.com/example/app/pull/7",
      action: { key: "merge", label: "Merge" },
      note: "squash please",
      requesterName: "Vincent",
    });
    expect(prompt).toContain("[work-product-action] issue=i1 workProduct=w1 action=merge");
    expect(prompt).toContain('Vincent asked you to "Merge" the result "Fix login redirect" in LAB-7');
    expect(prompt).toContain("https://github.com/example/app/pull/7");
    expect(prompt).toContain("Note: squash please");
    expect(prompt).toContain("PATCH /api/work-products/w1");
    expect(prompt).toContain('"pendingAction": null');
    expect(prompt).toContain('"outcome": "done"');
  });

  it("asks the agent to keep the offered actions and schedule current", () => {
    const prompt = buildWorkProductActionPrompt({
      issueId: "i1",
      identifier: "LAB-7",
      workProductId: "w1",
      title: "Year end post",
      url: null,
      action: { key: "publish_now", label: "Publish now" },
      note: null,
      requesterName: "Vincent",
    });
    expect(prompt).toContain("metadata.actions");
    expect(prompt).toContain("metadata.scheduledAt");
  });
});
