import { describe, expect, it } from "vitest";
import type { FederationUseCases, PullOutcome } from "../modules/federation/index.js";
import { createFederationPuller, fetchRetryDelayMs } from "../services/federation-puller.js";

function fakeFederation(script: Record<string, PullOutcome[]>, pulling: () => string[]) {
  const calls: string[] = [];
  const federation = {
    pullingLinks: async () => pulling(),
    pullOnce: async (linkId: string) => {
      calls.push(linkId);
      await new Promise((resolve) => setTimeout(resolve, 5));
      return script[linkId]?.shift() ?? { outcome: "stopped", messages: 0, elapsedMs: 5 };
    },
  } as unknown as FederationUseCases;
  return { federation, calls };
}

const held = (messages = 0): PullOutcome => ({ outcome: messages ? "received" : "empty", messages, elapsedMs: 25_000 });

describe("federation fetch loops", () => {
  it("fetches again right after each answer and ends when the link stops", async () => {
    const { federation, calls } = fakeFederation({ l1: [held(1), held(), held(2)] }, () => ["l1"]);
    const puller = createFederationPuller(federation);
    await puller.reconcile();
    expect(puller.running()).toEqual(["l1"]);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(calls).toEqual(["l1", "l1", "l1", "l1"]);
    expect(puller.running()).toEqual([]);
  });

  it("follows the links: starts new ones, stops removed ones, nothing after stop", async () => {
    let links = ["l1"];
    const forever: PullOutcome[] = Array.from({ length: 1000 }, () => held());
    const { federation } = fakeFederation({ l1: forever, l2: [...forever] }, () => links);
    const puller = createFederationPuller(federation);
    await puller.reconcile();
    links = ["l2"];
    await puller.reconcile();
    expect(puller.running()).toEqual(["l2"]);
    puller.stop();
    expect(puller.running()).toEqual([]);
    links = ["l1", "l2"];
    await puller.reconcile();
    expect(puller.running()).toEqual([]);
  });

  it("backs off after a failure instead of hammering the other side", async () => {
    const { federation, calls } = fakeFederation({ l1: [{ outcome: "failed", messages: 0, elapsedMs: 1, error: "ECONNREFUSED" }, held()] }, () => ["l1"]);
    const puller = createFederationPuller(federation);
    await puller.reconcile();
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(calls).toEqual(["l1"]);
    puller.stop();
    expect([1, 2, 3, 4, 5, 9].map(fetchRetryDelayMs)).toEqual([5_000, 10_000, 15_000, 15_000, 15_000, 15_000]);
  });
});
