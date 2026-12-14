import { describe, expect, it } from "vitest";
import type { NotifyKind } from "../domain/classify.js";
import type { BoardNotifyPorts, DeliveryTarget } from "./ports.js";
import { createHandleNotifyEvent } from "./use-cases.js";

function setup(overrides: Partial<BoardNotifyPorts> = {}) {
  const sent: { target: DeliveryTarget; text: string }[] = [];
  const timers: { at: number; run: () => void }[] = [];
  const logs: { level: string; message: string }[] = [];
  let clock = 1_000_000;
  const prefs: Record<string, Partial<Record<NotifyKind, boolean>>> = {};
  const ports: BoardNotifyPorts = {
    defaultRecipient: async () => "u-default",
    readPreferences: async (_companyId, userId) => ({ approval_needed: true, issue_blocked: true, issue_done: true, run_failed: true, ...prefs[userId] }),
    resolveTarget: async (_companyId, userId) => (userId === "u-unlinked" ? null : { channel: "discord_dm", endpointId: "e1", externalUserId: `discord-${userId}` }),
    readContext: async () => ({ issue: { identifier: "LAB-1", title: "Write the post", issuePrefix: "LAB" }, approvalTitle: null, agentName: "Mia" }),
    send: async (target, text) => { sent.push({ target, text }); },
    log: (level, message) => { logs.push({ level, message }); },
    now: () => clock,
    later: (ms, run) => { timers.push({ at: clock + ms, run }); },
    baseUrl: "https://pc.example.com",
    ...overrides,
  };
  const tick = async (ms: number) => {
    clock += ms;
    for (const timer of timers.filter((t) => t.at <= clock)) { timers.splice(timers.indexOf(timer), 1); timer.run(); }
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  return { handle: createHandleNotifyEvent(ports), sent, logs, prefs, tick };
}

const done = (overrides: Record<string, unknown> = {}) => ({
  eventType: "issue.updated", companyId: "c1", entityId: "i1", entityType: "issue", actorType: "agent", actorId: "a1",
  payload: { status: "done", _previous: { status: "in_review" }, responsibleUserId: "u1", ...overrides },
});

describe("board notify", () => {
  it("sends exactly one message for one event", async () => {
    const { handle, sent } = setup();
    await handle(done());
    expect(sent).toEqual([{
      target: { channel: "discord_dm", endpointId: "e1", externalUserId: "discord-u1" },
      text: "Done: LAB-1 Write the post (Mia)\nhttps://pc.example.com/LAB/issues/LAB-1",
    }]);
  });

  it("drops the same news when it arrives again, and sends it again much later", async () => {
    const { handle, sent, tick } = setup();
    await handle(done());
    await handle(done());
    await Promise.all([handle(done({ fromStatus: "todo" })), handle(done())]);
    expect(sent).toHaveLength(1);
    await tick(11 * 60_000);
    await handle(done());
    expect(sent).toHaveLength(2);
  });

  it("respects the person's switch per kind of event", async () => {
    const { handle, sent, prefs } = setup();
    prefs.u1 = { issue_done: false };
    await handle(done());
    await handle({ eventType: "agent.run.failed", companyId: "c1", entityId: "run-1", entityType: "heartbeat_run", payload: { issueId: "i1", error: "boom", responsibleUserId: "u1" } });
    expect(sent.map((m) => m.text.split(":")[0])).toEqual(["Run failed"]);
  });

  it("falls back to the company's responsible person when the event names nobody", async () => {
    const { handle, sent } = setup();
    await handle({ eventType: "agent.run.failed", companyId: "c1", entityId: "run-1", entityType: "heartbeat_run", payload: { issueId: "i1", error: "boom" } });
    expect(sent[0]?.target.externalUserId).toBe("discord-u-default");
    expect(sent[0]?.text).toBe("Run failed: LAB-1 Write the post (Mia)\nboom\nhttps://pc.example.com/LAB/issues/LAB-1");
  });

  it("sends nothing without a linked account and survives a failed delivery", async () => {
    const unlinked = setup();
    await unlinked.handle(done({ responsibleUserId: "u-unlinked" }));
    expect(unlinked.sent).toHaveLength(0);

    const failing = setup({ send: async () => { throw new Error("Discord said 403"); } });
    await expect(failing.handle(done())).resolves.toBeUndefined();
    expect(failing.logs.some((log) => log.level === "warn" && log.message.includes("not delivered"))).toBe(true);
  });

  it("ignores events it does not care about without reading anything", async () => {
    let reads = 0;
    const { handle, sent } = setup({ readPreferences: async () => { reads += 1; return { approval_needed: true, issue_blocked: true, issue_done: true, run_failed: true }; } });
    await handle({ eventType: "issue.comment.created", companyId: "c1", entityId: "i1", payload: {} });
    expect(sent).toHaveLength(0);
    expect(reads).toBe(0);
  });
});

const message = (kind: string, commentId: string, body = `Update ${commentId}`) => ({
  eventType: "issue.comment.created", companyId: "c1", entityId: "i1", entityType: "issue", actorType: "agent", actorId: "a1",
  payload: { commentId, messageKind: kind, responsibleUserId: "u1", body },
});

describe("board notify for agent messages", () => {
  it("delivers a result and a problem right away, each once", async () => {
    const { handle, sent } = setup();
    await handle(message("result", "cm-1"));
    await handle(message("result", "cm-1"));
    await handle(message("problem", "cm-2"));
    expect(sent).toHaveLength(2);
  });

  it("sends one status update per task and person in ten minutes and bundles the rest", async () => {
    const { handle, sent, tick } = setup({
      readContext: async (event) => ({
        issue: { identifier: "LAB-1", title: "Write the post", issuePrefix: "LAB" }, approvalTitle: null, agentName: "Sara",
        messageText: `text of ${event.entityId}`,
      }),
    });
    await handle(message("status", "cm-1"));
    await handle(message("status", "cm-2"));
    await handle(message("status", "cm-3"));
    expect(sent).toHaveLength(1);
    await tick(10 * 60_000);
    expect(sent).toHaveLength(2);
    expect(sent[1]?.text).toContain("2 updates");
    expect(sent[1]?.text).toContain("text of cm-3");
  });

  it("holds back a flood: at most six messages per task and person in an hour", async () => {
    const { handle, sent, logs } = setup();
    for (let i = 0; i < 20; i++) await handle(message("problem", `cm-${i}`));
    expect(sent).toHaveLength(6);
    expect(logs.some((log) => log.message.includes("held back"))).toBe(true);
  });
});

describe("board notify, answers", () => {
  const question = {
    eventType: "issue.interaction.created", companyId: "c1", entityId: "i1", entityType: "issue", actorType: "agent", actorId: "a1",
    payload: { interactionId: "q-1", interactionKind: "ask_user_questions", responsibleUserId: "u1" },
  };

  it("gives a question its answer buttons and remembers the message for the answer", async () => {
    const options: unknown[] = [];
    const recorded: unknown[] = [];
    const { handle } = setup({
      readContext: async () => ({
        issue: { identifier: "LAB-1", title: "Write the post", issuePrefix: "LAB" }, approvalTitle: null, agentName: "Mia",
        question: { prompt: "Tone?", options: ["Playful", "Serious"] },
        answers: [{ label: "Playful", questionId: "tone", optionId: "a" }, { label: "Serious", questionId: "tone", optionId: "b" }],
      }),
      send: async (_target, _text, sendOptions) => { options.push(sendOptions); return { channelId: "dm-9", messageId: "msg-1" }; },
      recordSent: async (record) => { recorded.push(record); },
    });
    await handle(question);
    expect(options).toEqual([{ buttons: [{ customId: "pcbn:q-1:0", label: "Playful" }, { customId: "pcbn:q-1:1", label: "Serious" }] }]);
    expect(recorded).toEqual([{
      companyId: "c1", endpointId: "e1", recipientUserId: "u1", providerChannelId: "dm-9", providerMessageId: "msg-1",
      kind: "question_open", issueId: "i1", interactionId: "q-1", optionIds: ["a", "b"],
    }]);
  });

  it("remembers every message about a task, so a reply finds its way back", async () => {
    const recorded: { kind: string; issueId: string | null; interactionId: string | null }[] = [];
    const { handle } = setup({
      send: async () => ({ channelId: "dm-9", messageId: "msg-2" }),
      recordSent: async (record) => { recorded.push(record); },
    });
    await handle(done());
    expect(recorded).toMatchObject([{ kind: "issue_done", issueId: "i1", interactionId: null, optionIds: [] }]);
  });
});

describe("board notify, action needed", () => {
  const ISSUE = "3b8f6a2e-6c1d-4e2a-9f7b-2a1c0d9e8f71";
  const blockedOnBoard = {
    eventType: "issue.updated", companyId: "c1", entityId: ISSUE, entityType: "issue", actorType: "agent", actorId: "a1",
    payload: { status: "blocked", _previous: { status: "in_progress" }, responsibleUserId: "u1",
      unblockDescriptor: { owner: "board", action: "Grant the app contents:write" } },
  };

  it("asks the person to act, with done and cannot buttons, and remembers the message", async () => {
    const sentWith: { text: string; options: unknown }[] = [];
    const recorded: unknown[] = [];
    const { handle } = setup({
      send: async (_target, text, options) => { sentWith.push({ text, options }); return { channelId: "dm-9", messageId: "msg-3" }; },
      recordSent: async (record) => { recorded.push(record); },
    });
    await handle(blockedOnBoard);
    expect(sentWith).toEqual([{
      text: "Action needed: LAB-1 Write the post (Mia)\nGrant the app contents:write\nhttps://pc.example.com/LAB/issues/LAB-1",
      options: { buttons: [{ customId: `pcbn:act:${ISSUE}:0`, label: "Done" }, { customId: `pcbn:act:${ISSUE}:1`, label: "Can't do it" }] },
    }]);
    expect(recorded).toMatchObject([{ kind: "action_needed", issueId: ISSUE, interactionId: null, optionIds: [] }]);
  });

  it("sends one message per matter, also after a restart forgot the recent ones", async () => {
    const asked: unknown[] = [];
    const { handle, sent } = setup({ alreadyDelivered: async (notify, userId) => { asked.push([notify.matter, userId]); return true; } });
    await handle(blockedOnBoard);
    expect(sent).toHaveLength(0);
    expect(asked).toEqual([["blocked", "u1"]]);
  });

  it("reports an action it could not deliver, so the task gets another next actor", async () => {
    const undelivered: unknown[] = [];
    const { handle } = setup({
      send: async () => { throw new Error("Discord said 403"); },
      onNotDelivered: async (notify) => { undelivered.push([notify.kind, notify.issueId]); },
    });
    await handle(blockedOnBoard);
    expect(undelivered).toEqual([["action_needed", ISSUE]]);
  });

  it("leaves a person without a linked channel to Paperclip's own inbox", async () => {
    const undelivered: unknown[] = [];
    const { handle, sent } = setup({ onNotDelivered: async (notify) => { undelivered.push(notify); } });
    await handle({ ...blockedOnBoard, payload: { ...blockedOnBoard.payload, responsibleUserId: "u-unlinked" } });
    expect(sent).toHaveLength(0);
    expect(undelivered).toHaveLength(0);
  });

  it("does not report other kinds it could not deliver", async () => {
    const undelivered: unknown[] = [];
    const { handle } = setup({
      send: async () => { throw new Error("Discord said 403"); },
      onNotDelivered: async (notify) => { undelivered.push(notify); },
    });
    await handle(done());
    expect(undelivered).toHaveLength(0);
  });
});
