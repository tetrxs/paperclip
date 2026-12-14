import { describe, expect, it } from "vitest";
import { buildNotifyMessage } from "./message.js";

const issue = { identifier: "LAB-12", title: "Publish the Friday post", issuePrefix: "LAB" };

describe("buildNotifyMessage", () => {
  it("names a failing app and says that agents continue without it", () => {
    const text = buildNotifyMessage({ kind: "connection_outage", entityId: "o1", detail: "Team-Chat fails since 2026-12-14 15:20 UTC: HTTP error." },
      { issue: null, approvalTitle: null, agentName: null, baseUrl: null });
    expect(text.split("\n")).toEqual([
      "App failing",
      "Team-Chat fails since 2026-12-14 15:20 UTC: HTTP error.",
      "Agents continue without it. Fix it or remove it under Connectors; the next working call closes this.",
    ]);
  });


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

describe("buildNotifyMessage for agent messages and questions", () => {
  const context = { issue: { identifier: "LAB-7", title: "Plan the launch post", issuePrefix: "LAB" }, approvalTitle: null, agentName: "Mia", baseUrl: "https://pc.example.com" };

  it("says who writes about which task, then the message itself", () => {
    expect(buildNotifyMessage(
      { kind: "agent_message", entityId: "cm-1", detail: null, messageKind: "problem" },
      { ...context, messageText: "I cannot reach the image library.\nThe key was revoked." },
    )).toBe("Mia, problem on LAB-7 Plan the launch post:\nI cannot reach the image library.\nThe key was revoked.\nhttps://pc.example.com/LAB/issues/LAB-7");
  });

  it("lists the question and its options", () => {
    expect(buildNotifyMessage(
      { kind: "question_open", entityId: "ix-1", detail: null },
      { ...context, question: { prompt: "Which tone fits?", options: ["Playful", "Serious"] } },
    )).toBe("Mia asks on LAB-7 Plan the launch post:\nWhich tone fits?\n1. Playful\n2. Serious\nhttps://pc.example.com/LAB/issues/LAB-7");
  });
});
