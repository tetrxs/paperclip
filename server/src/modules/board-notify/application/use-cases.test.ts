import { describe, expect, it } from "vitest";
import type { NotifyKind } from "../domain/classify.js";
import type { BoardNotifyPorts, DeliveryTarget } from "./ports.js";
import { createHandleNotifyEvent } from "./use-cases.js";

function setup(overrides: Partial<BoardNotifyPorts> = {}) {
  const sent: { target: DeliveryTarget; text: string }[] = [];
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
    baseUrl: "https://pc.example.com",
    ...overrides,
  };
  return { handle: createHandleNotifyEvent(ports), sent, logs, prefs, tick: (ms: number) => { clock += ms; } };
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
    tick(11 * 60_000);
    await handle(done());
    expect(sent).toHaveLength(2);
  });

  it("respects the person's switch per kind of event", async () => {
    const { handle, sent, prefs } = setup();
    prefs.u1 = { issue_done: false };
    await handle(done());
    await handle({ ...done(), payload: { status: "blocked", _previous: { status: "in_progress" }, responsibleUserId: "u1" } });
    expect(sent.map((m) => m.text.split(":")[0])).toEqual(["Blocked"]);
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
