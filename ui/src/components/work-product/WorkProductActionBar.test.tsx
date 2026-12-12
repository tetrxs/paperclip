// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { IssueWorkProduct } from "@paperclipai/shared";
import { WorkProductActionBarView, type WorkProductActionBarViewProps } from "./WorkProductActionBar";

const now = Date.parse("2026-12-11T12:00:00Z");
const product = (type: IssueWorkProduct["type"], metadata: Record<string, unknown>): IssueWorkProduct => ({
  id: "w1", companyId: "c", projectId: null, issueId: "i1", executionWorkspaceId: null, runtimeServiceId: null,
  type, provider: "github", externalId: null, title: "Fix search field focus", url: "https://github.com/example/app/pull/12",
  status: "active", reviewState: "none", isPrimary: false, healthStatus: "unknown", summary: null, metadata,
  sourceTrust: null, createdByRunId: null, createdAt: new Date(now), updatedAt: new Date(now),
} as IssueWorkProduct);

function render(props: Partial<WorkProductActionBarViewProps> & { workProduct: IssueWorkProduct }) {
  document.body.innerHTML = renderToStaticMarkup(
    <WorkProductActionBarView now={now} agentName={null} confirming={null} note="" error={null} busy={false}
      onStart={() => {}} onCancel={() => {}} onConfirm={() => {}} onNoteChange={() => {}} {...props} />,
  );
  return document.querySelector("[data-work-product-actions]");
}

describe("WorkProductActionBarView", () => {
  it("offers Merge on an open pull request", () => {
    const bar = render({ workProduct: product("pull_request", { state: "open", draft: false }) });
    const buttons = [...bar!.querySelectorAll("button")].map((b) => b.textContent);
    expect(buttons).toEqual(["Merge"]);
  });

  it("renders nothing when there is nothing to do or show", () => {
    expect(render({ workProduct: product("pull_request", { state: "draft", draft: true }) })).toBeNull();
  });

  it("asks before acting and names the result", () => {
    const bar = render({ workProduct: product("pull_request", { state: "open" }), confirming: { key: "merge", label: "Merge" } });
    expect(bar!.textContent).toContain("Merge “Fix search field focus”?");
    expect([...bar!.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Confirm", "Cancel"]);
    expect(bar!.querySelector("input")).toBeNull();
  });

  it("lets the person add a note where the action takes one", () => {
    const post = product("preview_url", { kind: "scheduled_post", actions: [{ key: "reschedule", label: "Reschedule", input: "note" }] });
    const bar = render({ workProduct: post, confirming: { key: "reschedule", label: "Reschedule", input: "note" } });
    expect(bar!.querySelector("input")?.getAttribute("aria-label")).toBe("Note for the agent");
  });

  it("shows a pending request with the agent instead of buttons", () => {
    const requestedAt = new Date(now - 20_000).toISOString();
    const bar = render({ workProduct: product("pull_request", { state: "open", pendingAction: { key: "merge", label: "Merge", requestedAt } }), agentName: "Emil" });
    expect(bar!.textContent).toContain("Merge requested, Emil is on it");
    expect(bar!.querySelectorAll("button")).toHaveLength(0);
    expect(bar!.querySelector("[role=status]")).not.toBeNull();
  });

  it("says so when a request got no answer, and offers the action again", () => {
    const requestedAt = new Date(now - 20 * 60_000).toISOString();
    const bar = render({ workProduct: product("pull_request", { state: "open", pendingAction: { key: "merge", label: "Merge", requestedAt } }), agentName: "Emil" });
    expect(bar!.querySelector("[data-action-unanswered]")?.textContent).toBe("Merge requested 20 min ago, no answer from Emil yet. You can ask again.");
    expect([...bar!.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Merge"]);
  });

  it("does not call an answered request unanswered", () => {
    const requestedAt = new Date(now - 20 * 60_000).toISOString();
    const at = new Date(now - 19 * 60_000).toISOString();
    const bar = render({ workProduct: product("pull_request", { state: "open", pendingAction: { key: "merge", label: "Merge", requestedAt }, lastAction: { key: "merge", outcome: "failed", message: "Conflict.", at } }) });
    expect(bar!.querySelector("[data-action-unanswered]")).toBeNull();
    expect(bar!.querySelector("[data-last-action=failed]")).not.toBeNull();
  });

  it("shows how the last request ended", () => {
    const failed = render({ workProduct: product("pull_request", { state: "open", lastAction: { key: "merge", outcome: "failed", message: "Required check \"test\" is failing." } }) });
    expect(failed!.querySelector("[data-last-action=failed]")?.textContent).toBe("Merge failed: Required check \"test\" is failing.");
    const done = render({ workProduct: product("pull_request", { state: "merged", lastAction: { key: "merge", outcome: "done", message: "Squashed and merged into main." } }) });
    expect(done!.querySelector("[data-last-action=done]")?.textContent).toBe("Squashed and merged into main.");
  });

  it("shows when a post is scheduled and the actions the agent offers", () => {
    const post = product("preview_url", { kind: "scheduled_post", scheduledAt: "2026-12-30T09:00:00Z",
      actions: [{ key: "publish_now", label: "Publish now" }, { key: "reschedule", label: "Reschedule", input: "note" }] });
    const bar = render({ workProduct: post });
    expect(bar!.querySelector("[data-scheduled-at]")?.getAttribute("data-scheduled-at")).toBe("2026-12-30T09:00:00.000Z");
    expect(bar!.textContent).toMatch(/Scheduled for /);
    expect([...bar!.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Publish now", "Reschedule"]);
  });

  it("shows the server's reason when a request fails", () => {
    const bar = render({ workProduct: product("pull_request", { state: "open" }), error: "Emil is paused, so nobody can carry this out right now." });
    expect(bar!.querySelector("[role=alert]")?.textContent).toBe("Emil is paused, so nobody can carry this out right now.");
  });
});
