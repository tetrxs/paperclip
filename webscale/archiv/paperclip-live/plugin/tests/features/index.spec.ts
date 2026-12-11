import { describe, expect, it } from "vitest";
import { workerFeatureCapabilities, workerFeatures } from "../../src/features/index.js";
import type { WorkerFeature } from "../../src/features/types.js";

describe("worker feature registry", () => {
  it("uses the folder name as feature id, without duplicates", () => {
    const ids = workerFeatures.map((feature) => feature.id);
    expect(ids).toEqual(["mention-wake"]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("merges capabilities without duplicates, in order of first use", () => {
    const a: WorkerFeature = { id: "a", capabilities: ["issues.read", "agents.read"], setup() {} };
    const b: WorkerFeature = { id: "b", capabilities: ["agents.read", "events.subscribe"], setup() {} };
    expect(workerFeatureCapabilities([a, b])).toEqual(["issues.read", "agents.read", "events.subscribe"]);
  });
});
