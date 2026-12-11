import { describe, expect, it } from "vitest";
import { buildNotifyMessage } from "./message.js";

const issue = { identifier: "LAB-12", title: "Publish the Friday post", issuePrefix: "LAB" };

describe("buildNotifyMessage", () => {
  it("says what happened, names the task and links to it", () => {
    expect(buildNotifyMessage({ kind: "approval_needed", entityId: "ap-1", detail: null }, { issue, approvalTitle: "Post veröffentlichen?", agentName: null, baseUrl: "https://pc.example.com/" }))
      .toBe("Approval needed: Post veröffentlichen?\nLAB-12 Publish the Friday post\nhttps://pc.example.com/LAB/approvals/ap-1");
    expect(buildNotifyMessage({ kind: "issue_blocked", entityId: "i1", detail: null }, { issue, approvalTitle: null, agentName: "Mia", baseUrl: "https://pc.example.com" }))
      .toBe("Blocked: LAB-12 Publish the Friday post (Mia)\nhttps://pc.example.com/LAB/issues/LAB-12");
    expect(buildNotifyMessage({ kind: "issue_done", entityId: "i1", detail: null }, { issue, approvalTitle: null, agentName: "Mia", baseUrl: null }))
      .toBe("Done: LAB-12 Publish the Friday post (Mia)");
    expect(buildNotifyMessage({ kind: "run_failed", entityId: "run-1", detail: "Process exited with code 1" }, { issue, approvalTitle: null, agentName: "Emil", baseUrl: null }))
      .toBe("Run failed: LAB-12 Publish the Friday post (Emil)\nProcess exited with code 1");
  });

  it("works without a task and keeps messages short", () => {
    const text = buildNotifyMessage({ kind: "run_failed", entityId: "run-1", detail: "x".repeat(900) }, { issue: null, approvalTitle: null, agentName: null, baseUrl: null });
    expect(text.startsWith("Run failed\n")).toBe(true);
    expect(text.length).toBeLessThanOrEqual(400);
  });
});
