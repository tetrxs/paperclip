import { describe, expect, it } from "vitest";
import type { Db } from "@paperclipai/db";
import { createFlowCheck } from "./index.js";

function setup() {
  const repaired: string[] = [];
  const flowCheck = createFlowCheck({} as Db, {
    async repairEndLink({ issueId }) { repaired.push(issueId); return "handed_to_manager"; },
    log() {},
  }, {
    store: {
      async loadChain() { return new Map([["a", { id: "a", status: "blocked", blockerIds: [] }]]); },
      async listOpenIssuesOfAgent() { return ["a"]; },
    },
  });
  return { flowCheck, repaired };
}

describe("flow check domain events", () => {
  it("checks the chain when recovery blocks a task", async () => {
    const { flowCheck, repaired } = setup();
    await flowCheck.onDomainEvent({ eventType: "issue.updated", companyId: "c", entityId: "a", actorType: "system", payload: { status: "blocked" } });
    expect(repaired).toEqual(["a"]);
  });

  it("checks an agent's tasks when its status changes", async () => {
    const { flowCheck, repaired } = setup();
    await flowCheck.onDomainEvent({ eventType: "agent.status_changed", companyId: "c", entityId: "paul", actorType: "user", payload: {} });
    expect(repaired).toEqual(["a"]);
  });

  it("ignores a task an agent blocks itself and other events", async () => {
    const { flowCheck, repaired } = setup();
    await flowCheck.onDomainEvent({ eventType: "issue.updated", companyId: "c", entityId: "a", actorType: "agent", payload: { status: "blocked" } });
    await flowCheck.onDomainEvent({ eventType: "issue.updated", companyId: "c", entityId: "a", actorType: "system", payload: { status: "todo" } });
    await flowCheck.onDomainEvent({ eventType: "issue.comment.created", companyId: "c", entityId: "a", actorType: "system", payload: {} });
    expect(repaired).toEqual([]);
  });
});
