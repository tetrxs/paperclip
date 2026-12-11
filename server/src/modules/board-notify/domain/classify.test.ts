import { describe, expect, it } from "vitest";
import { classifyNotifyEvent } from "./classify.js";

const base = { companyId: "c1", actorType: "agent", actorId: "agent-1" };

describe("classifyNotifyEvent", () => {
  it("turns a new approval into an approval request for the responsible person", () => {
    expect(classifyNotifyEvent({
      ...base, eventType: "approval.created", entityId: "ap-1", entityType: "approval",
      payload: { type: "request_board_approval", issueIds: ["i1"], responsibleUserId: "u1" },
    })).toEqual({
      kind: "approval_needed", companyId: "c1", entityId: "ap-1", issueId: "i1",
      recipientUserId: "u1", dedupeKey: "approval_needed:ap-1", detail: null,
    });
  });

  it("notices a task that becomes blocked or done, in both update shapes", () => {
    const blocked = classifyNotifyEvent({
      ...base, eventType: "issue.updated", entityId: "i1", entityType: "issue",
      payload: { status: "blocked", _previous: { status: "in_progress" }, responsibleUserId: "u1" },
    });
    expect(blocked).toMatchObject({ kind: "issue_blocked", issueId: "i1", dedupeKey: "issue_blocked:i1" });
    const done = classifyNotifyEvent({
      ...base, eventType: "issue.updated", entityId: "i1", entityType: "issue",
      payload: { fromStatus: "in_review", toStatus: "done", source: "native_status_decision", responsibleUserId: "u1" },
    });
    expect(done).toMatchObject({ kind: "issue_done", issueId: "i1", recipientUserId: "u1" });
  });

  it("ignores updates that do not change the status to blocked or done", () => {
    const update = (payload: Record<string, unknown>) => classifyNotifyEvent({
      ...base, eventType: "issue.updated", entityId: "i1", entityType: "issue", payload,
    });
    expect(update({ title: "New title" })).toBeNull();
    expect(update({ status: "in_progress", _previous: { status: "todo" } })).toBeNull();
    expect(update({ status: "done", _previous: { status: "done" } })).toBeNull();
  });

  it("reports a failed run with its error", () => {
    expect(classifyNotifyEvent({
      ...base, eventType: "agent.run.failed", entityId: "run-1", entityType: "heartbeat_run",
      payload: { runId: "run-1", issueId: "i1", status: "failed", error: "Process exited with code 1\nstack..." },
    })).toEqual({
      kind: "run_failed", companyId: "c1", entityId: "run-1", issueId: "i1",
      recipientUserId: null, dedupeKey: "run_failed:i1", detail: "Process exited with code 1",
    });
  });

  it("treats retries of the same task as one failure", () => {
    const failed = (runId: string) => classifyNotifyEvent({
      ...base, eventType: "agent.run.failed", entityId: runId, entityType: "heartbeat_run",
      payload: { runId, issueId: "i1", error: "boom" },
    });
    expect(failed("run-1")?.dedupeKey).toBe(failed("run-2")?.dedupeKey);
    expect(classifyNotifyEvent({
      ...base, eventType: "agent.run.failed", entityId: "run-3", entityType: "heartbeat_run", payload: { error: "boom" },
    })?.dedupeKey).toBe("run_failed:run-3");
  });

  it("notices a task that recovery blocked and handed to the board, with what unblocks it", () => {
    expect(classifyNotifyEvent({
      companyId: "c1", actorType: "system", actorId: "recovery", eventType: "issue.updated", entityId: "i1", entityType: "issue",
      payload: { status: "blocked", previousStatus: "in_progress", recoveryOwnerType: "board", responsibleUserId: "u1" },
    })).toMatchObject({ kind: "issue_blocked", recipientUserId: "u1", detail: "Paperclip stopped retrying and handed it to you." });
    expect(classifyNotifyEvent({
      ...base, eventType: "issue.updated", entityId: "i1", entityType: "issue",
      payload: { status: "blocked", _previous: { status: "in_progress" }, unblockDescriptor: { owner: "board", action: "Grant access to the ledger" } },
    })?.detail).toBe("Grant access to the ledger");
  });

  it("stays quiet about what the person did themselves and about other events", () => {
    expect(classifyNotifyEvent({
      companyId: "c1", actorType: "user", actorId: "u1", eventType: "issue.updated", entityId: "i1", entityType: "issue",
      payload: { status: "done", _previous: { status: "todo" }, responsibleUserId: "u1" },
    })).toBeNull();
    expect(classifyNotifyEvent({ ...base, eventType: "issue.comment.created", entityId: "i1", payload: {} })).toBeNull();
    expect(classifyNotifyEvent({ ...base, companyId: null, eventType: "approval.created", entityId: "a", payload: {} })).toBeNull();
  });
});

describe("classifyNotifyEvent for agent messages and open questions", () => {
  const comment = (payload: Record<string, unknown>, actorType = "agent") => ({
    ...base, actorType, eventType: "issue.comment.created", entityId: "i1", entityType: "issue",
    payload: { commentId: "cm-1", responsibleUserId: "u1", ...payload },
  });

  it("turns an agent comment marked as a message into an agent message", () => {
    expect(classifyNotifyEvent(comment({ messageKind: "result" }))).toEqual({
      kind: "agent_message", companyId: "c1", entityId: "cm-1", issueId: "i1", recipientUserId: "u1",
      dedupeKey: "agent_message:cm-1", detail: null, messageKind: "result",
    });
  });

  it("ignores ordinary comments, unknown kinds and messages from people", () => {
    expect(classifyNotifyEvent(comment({}))).toBeNull();
    expect(classifyNotifyEvent(comment({ messageKind: "gossip" }))).toBeNull();
    expect(classifyNotifyEvent(comment({ messageKind: "result" }, "user"))).toBeNull();
  });

  it("turns an agent's question card for a person into an open question", () => {
    const event = {
      ...base, eventType: "issue.interaction.created", entityId: "i1", entityType: "issue",
      payload: { interactionId: "ix-1", interactionKind: "ask_user_questions", addresseeUserId: "u2", responsibleUserId: "u1" },
    };
    expect(classifyNotifyEvent(event)).toMatchObject({
      kind: "question_open", entityId: "ix-1", issueId: "i1", recipientUserId: "u2", dedupeKey: "question_open:ix-1",
    });
    expect(classifyNotifyEvent({ ...event, payload: { ...event.payload, addresseeUserId: null } })).toMatchObject({ recipientUserId: "u1" });
  });

  it("leaves questions for agents and other interaction kinds to Paperclip", () => {
    const event = { ...base, eventType: "issue.interaction.created", entityId: "i1", entityType: "issue" };
    expect(classifyNotifyEvent({ ...event, payload: { interactionId: "ix-1", interactionKind: "ask_user_questions", addresseeAgentId: "a2" } })).toBeNull();
    expect(classifyNotifyEvent({ ...event, payload: { interactionId: "ix-1", interactionKind: "suggest_tasks" } })).toBeNull();
  });
});
