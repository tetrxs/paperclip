import { describe, expect, it } from "vitest";
import type { OutagePorts, OutageRecord, SettledCall } from "./ports.js";
import { createConnectionOutages } from "./use-cases.js";

function harness(calls: Record<string, Omit<SettledCall, "companyId" | "connectionId" | "connectionName">>) {
  const outages: (OutageRecord & { status: "open" | "closed" })[] = [];
  const told: string[] = [];
  let clock = Date.parse("2026-12-14T15:00:00Z");
  const ports: OutagePorts = {
    async readCall(id) {
      const call = calls[id];
      return call ? { companyId: "c1", connectionId: "k1", connectionName: "Team-Chat", ...call } : null;
    },
    async findOpen(connectionId) {
      return outages.find((o) => o.connectionId === connectionId && o.status === "open") ?? null;
    },
    async open(call, at) {
      if (outages.some((o) => o.connectionId === call.connectionId && o.status === "open")) return null;
      const outage = { id: `o${outages.length + 1}`, companyId: call.companyId, connectionId: call.connectionId, connectionName: call.connectionName,
        firstSeenAt: at, lastSeenAt: at, failureCount: 1, lastErrorCode: call.errorCode, lastErrorMessage: call.errorMessage, notifiedAt: null, status: "open" as const };
      outages.push(outage);
      return outage;
    },
    async recordFailure(id, call, at) {
      const outage = outages.find((o) => o.id === id)!;
      outage.failureCount += 1;
      outage.lastSeenAt = at;
      outage.lastErrorCode = call.errorCode;
    },
    async close(id) { outages.find((o) => o.id === id)!.status = "closed"; },
    async markNotified(id, at) {
      const outage = outages.find((o) => o.id === id)!;
      if (outage.notifiedAt) return false;
      outage.notifiedAt = at;
      return true;
    },
    async listOpen() { return outages.filter((o) => o.status === "open"); },
    async notifyOpened(outage) { told.push(outage.id); },
    now: () => new Date(clock += 1000),
    log: () => {},
  };
  return { module: createConnectionOutages(ports), outages, told };
}

const fail = { status: "failed", errorCode: "mcp_remote_status", errorMessage: "Remote MCP server returned an HTTP error." };
const ok = { status: "succeeded", errorCode: null, errorMessage: null };

describe("connection outages", () => {
  it("opens one outage and tells the person once, however many calls fail", async () => {
    const { module, outages, told } = harness({ a: fail, b: fail, c: fail });
    for (const id of ["a", "b", "c"]) await module.observeCall(id);
    expect(outages).toHaveLength(1);
    expect(outages[0]).toMatchObject({ status: "open", failureCount: 3 });
    expect(told).toEqual(["o1"]);
    expect(await module.listOpen("c1")).toHaveLength(1);
  });

  it("closes the outage on the next successful call and opens a new one on a later failure", async () => {
    const { module, outages, told } = harness({ a: fail, b: ok, c: fail });
    for (const id of ["a", "b", "c"]) await module.observeCall(id);
    expect(outages.map((o) => o.status)).toEqual(["closed", "open"]);
    expect(told).toEqual(["o1", "o2"]);
  });

  it("does not open an outage for a call the agent got wrong", async () => {
    const { module, outages } = harness({ a: { status: "failed", errorCode: "tool_not_found", errorMessage: "no such tool" } });
    await module.observeCall("a");
    expect(outages).toHaveLength(0);
  });

  it("ignores calls without a connection", async () => {
    const { module, outages } = harness({});
    await module.observeCall("missing");
    expect(outages).toHaveLength(0);
  });

  it("closes the outage when the person's health check passes, because agents no longer call it", async () => {
    const { module, outages } = harness({ a: fail });
    await module.observeCall("a");
    await module.connectionRecovered("k1");
    await module.connectionRecovered("k1");
    expect(outages.map((o) => o.status)).toEqual(["closed"]);
  });
});
