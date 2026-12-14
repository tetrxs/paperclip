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

  it("notices a task that becomes done, in both update shapes", () => {
    const done = classifyNotifyEvent({
      ...base, eventType: "issue.updated", entityId: "i1", entityType: "issue",
      payload: { fromStatus: "in_review", toStatus: "done", source: "native_status_decision", responsibleUserId: "u1" },
    });
    expect(done).toMatchObject({ kind: "issue_done", issueId: "i1", recipientUserId: "u1" });
    expect(classifyNotifyEvent({
      ...base, eventType: "issue.updated", entityId: "i1", entityType: "issue",
      payload: { status: "done", _previous: { status: "in_progress" }, responsibleUserId: "u1" },
    })).toMatchObject({ kind: "issue_done" });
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

  const blockedUpdate = (payload: Record<string, unknown>, actor: Record<string, unknown> = base) => classifyNotifyEvent({
    ...actor, eventType: "issue.updated", entityId: "i1", entityType: "issue",
    payload: { status: "blocked", _previous: { status: "in_progress" }, responsibleUserId: "u1", ...payload },
  } as Parameters<typeof classifyNotifyEvent>[0]);

  it("asks the board to act when a task is blocked on the board, with what to do", () => {
    expect(blockedUpdate({ unblockDescriptor: { owner: "board", action: "Grant access to the ledger" } })).toEqual({
      kind: "action_needed", companyId: "c1", entityId: "i1", issueId: "i1", recipientUserId: "u1",
      dedupeKey: "action_needed:i1:blocked:Grant access to the ledger", detail: "Grant access to the ledger", matter: "blocked",
    });
  });

  it("asks the named person to act when a task is blocked on them", () => {
    expect(blockedUpdate({ unblockDescriptor: { owner: { userId: "u2" }, action: "Sign the contract" } }))
      .toMatchObject({ kind: "action_needed", recipientUserId: "u2", detail: "Sign the contract" });
  });

  it("asks the board to act when recovery stopped retrying and handed the task to it", () => {
    expect(blockedUpdate({ previousStatus: "in_progress", _previous: undefined, recoveryOwnerType: "board" },
      { companyId: "c1", actorType: "system", actorId: "recovery" }))
      .toMatchObject({ kind: "action_needed", recipientUserId: "u1", detail: "Paperclip stopped retrying and handed it to you." });
  });

  it("stays quiet when an agent owns the block or nobody is named, since no person has to act", () => {
    expect(blockedUpdate({ unblockDescriptor: { owner: { agentId: "agent-2" }, action: "Finish the import" } })).toBeNull();
    expect(blockedUpdate({})).toBeNull();
  });

  it("asks a person to act when a task is handed to them", () => {
    expect(classifyNotifyEvent({
      ...base, eventType: "issue.updated", entityId: "i1", entityType: "issue",
      payload: { status: "in_review", assigneeUserId: "u2", _previous: { status: "in_progress", assigneeUserId: null }, responsibleUserId: "u1" },
    })).toEqual({
      kind: "action_needed", companyId: "c1", entityId: "i1", issueId: "i1", recipientUserId: "u2",
      dedupeKey: "action_needed:i1:assigned:u2", detail: "Assigned to you.", matter: "assigned",
    });
    expect(classifyNotifyEvent({
      ...base, eventType: "issue.updated", entityId: "i1", entityType: "issue",
      payload: { changes: { assigneeUserId: { from: null, to: "u2" } } },
    })).toMatchObject({ kind: "action_needed", recipientUserId: "u2", matter: "assigned" });
  });

  it("does not repeat a handover that did not change the person, and not for closed tasks", () => {
    const update = (payload: Record<string, unknown>) => classifyNotifyEvent({
      ...base, eventType: "issue.updated", entityId: "i1", entityType: "issue", payload,
    });
    expect(update({ assigneeUserId: "u2", _previous: { assigneeUserId: "u2" } })).toBeNull();
    expect(update({ assigneeUserId: null, _previous: { assigneeUserId: "u2" } })).toBeNull();
    expect(update({ status: "cancelled", assigneeUserId: "u2", _previous: { status: "todo" } })).toBeNull();
  });

  it("stays quiet about what the person did themselves and about other events", () => {
    expect(classifyNotifyEvent({
      companyId: "c1", actorType: "user", actorId: "u1", eventType: "issue.updated", entityId: "i1", entityType: "issue",
      payload: { status: "done", _previous: { status: "todo" }, responsibleUserId: "u1" },
    })).toBeNull();
    expect(classifyNotifyEvent({
      companyId: "c1", actorType: "user", actorId: "u2", eventType: "issue.updated", entityId: "i1", entityType: "issue",
      payload: { assigneeUserId: "u2", _previous: { assigneeUserId: null }, responsibleUserId: "u1" },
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

  it("tells the responsible person once about a failing connection, without a task", () => {
    const event = { ...base, eventType: "connection.outage_opened", entityId: "o1", entityType: "connection_incident", actorType: "system",
      payload: { connectionId: "k1", summary: "Team-Chat fails since 2026-12-14 15:20 UTC: HTTP error." } };
    expect(classifyNotifyEvent(event)).toMatchObject({
      kind: "connection_outage", entityId: "o1", issueId: null, recipientUserId: null,
      dedupeKey: "connection_outage:o1", detail: "Team-Chat fails since 2026-12-14 15:20 UTC: HTTP error.",
    });
    expect(classifyNotifyEvent({ ...event, payload: {} })).toBeNull();
  });
});
