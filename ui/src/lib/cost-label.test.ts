import { describe, expect, it } from "vitest";
import { formatCostCentsLabel, formatCostUsdLabel } from "./cost-label";

describe("cost labels", () => {
  it("formats dollars and cents", () => {
    expect(formatCostUsdLabel(0.4211)).toBe("$0.42");
    expect(formatCostCentsLabel(1234)).toBe("$12.34");
  });
  it("marks sub-cent amounts", () => {
    expect(formatCostUsdLabel(0.003)).toBe("<$0.01");
    expect(formatCostCentsLabel(0.4)).toBe("<$0.01");
  });
  it("returns undefined without a positive amount", () => {
    for (const value of [0, -1, Number.NaN, undefined, null]) {
      expect(formatCostUsdLabel(value)).toBeUndefined();
      expect(formatCostCentsLabel(value)).toBeUndefined();
    }
  });
});

describe("runCostLabel", () => {
  it("reads the cost a run reported in its usage", async () => {
    const { runCostLabel } = await import("./cost-label");
    expect(runCostLabel({ inputTokens: 10, costUsd: 0.0193 })).toBe("$0.02");
    expect(runCostLabel({ costUsd: 0 })).toBeUndefined();
    expect(runCostLabel({ costUsd: "0.5" })).toBeUndefined();
    expect(runCostLabel(null)).toBeUndefined();
  });
});
