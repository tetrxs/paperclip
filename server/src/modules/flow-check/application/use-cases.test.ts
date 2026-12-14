import { describe, expect, it } from "vitest";
import type { ChainNode } from "../domain/chain.js";
import type { FlowCheckPorts } from "./ports.js";
import { createFlowCheck } from "./use-cases.js";

function graph(nodes: ChainNode[]) {
  return new Map(nodes.map((node) => [node.id, node]));
}

function fakePorts(nodes: ChainNode[], agentIssues: Record<string, string[]> = {}) {
  const repaired: string[] = [];
  const ports: FlowCheckPorts = {
    async loadChain() { return graph(nodes); },
    async listOpenIssuesOfAgent(_companyId, agentId) { return agentIssues[agentId] ?? []; },
    async repairEndLink({ issueId }) { repaired.push(issueId); return "handed_to_manager"; },
    log() {},
  };
  return { ports, repaired };
}

describe("flow check", () => {
  it("repairs the end link of the chain a stalled task belongs to", async () => {
    const { ports, repaired } = fakePorts([
      { id: "a", status: "blocked", blockerIds: [] },
      { id: "b", status: "blocked", blockerIds: ["a"] },
    ]);
    await createFlowCheck(ports).onIssueStalled({ companyId: "c", issueId: "b" });
    expect(repaired).toEqual(["a"]);
  });

  it("repairs a stalled task that is itself the end link", async () => {
    const { ports, repaired } = fakePorts([{ id: "a", status: "blocked", blockerIds: [] }]);
    await createFlowCheck(ports).onIssueStalled({ companyId: "c", issueId: "a" });
    expect(repaired).toEqual(["a"]);
  });

  it("repairs only the paused agent's own end links", async () => {
    const { ports, repaired } = fakePorts([
      { id: "a", status: "todo", blockerIds: [] },
      { id: "x", status: "todo", blockerIds: ["y"] },
      { id: "y", status: "todo", blockerIds: [] },
    ], { paul: ["a", "x"] });
    await createFlowCheck(ports).onAgentStatusChanged({ companyId: "c", agentId: "paul" });
    expect(repaired).toEqual(["a"]);
  });

  it("does nothing for an agent without open tasks", async () => {
    const { ports, repaired } = fakePorts([]);
    await createFlowCheck(ports).onAgentStatusChanged({ companyId: "c", agentId: "paul" });
    expect(repaired).toEqual([]);
  });

  it("keeps going when one repair fails", async () => {
    const repaired: string[] = [];
    const logged: string[] = [];
    const ports: FlowCheckPorts = {
      async loadChain() {
        return graph([
          { id: "a", status: "todo", blockerIds: [] },
          { id: "b", status: "todo", blockerIds: [] },
          { id: "c", status: "blocked", blockerIds: ["a", "b"] },
        ]);
      },
      async listOpenIssuesOfAgent() { return []; },
      async repairEndLink({ issueId }) {
        if (issueId === "a") throw new Error("boom");
        repaired.push(issueId);
        return "handed_to_manager";
      },
      log(_level, message) { logged.push(message); },
    };
    await createFlowCheck(ports).onIssueStalled({ companyId: "co", issueId: "c" });
    expect(repaired).toEqual(["b"]);
    expect(logged).toContain("flow check repair failed");
  });
});
