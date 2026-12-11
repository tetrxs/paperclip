import { describe, expect, it } from "vitest";
import type { TranscriptEntry } from "@/adapters";
import { buildMergedTurnSummary, buildTurnSummary } from "./transcript-adapter";
import { turnSummaryMetrics } from "./TaskChatTurn";

const TS = "2026-12-11T12:00:00.000Z";

function result(costUsd: number, subtype = "success"): TranscriptEntry {
  return { kind: "result", ts: TS, text: "", inputTokens: 1000, outputTokens: 100, cachedTokens: 0, costUsd, subtype, isError: false, errors: [] };
}

describe("turn summary cost", () => {
  it("adds the run's reported cost", () => {
    expect(buildTurnSummary([result(0.0421)]).costLabel).toBe("$0.04");
  });

  it("shows nothing without cost data instead of $0.00", () => {
    expect(buildTurnSummary([result(0)]).costLabel).toBeUndefined();
    expect(buildTurnSummary([{ kind: "assistant", ts: TS, text: "hi" }]).costLabel).toBeUndefined();
  });

  it("marks sub-cent runs as below one cent", () => {
    expect(buildTurnSummary([result(0.0031)]).costLabel).toBe("<$0.01");
  });

  it("ignores session-cumulative usage that may include earlier runs", () => {
    expect(buildTurnSummary([result(0.02), result(5, "paperclip_runner_session_usage")]).costLabel).toBe("$0.02");
  });

  it("sums merged back-to-back runs", () => {
    const summary = buildMergedTurnSummary([{ entries: [result(0.02)] }, { entries: [result(0.03)] }]);
    expect(summary.costLabel).toBe("$0.05");
  });

  it("puts the cost last in the header metrics", () => {
    expect(turnSummaryMetrics({ durationLabel: "38s", toolCount: 2, added: 0, removed: 0, tokensLabel: "1.1k tokens", costLabel: "$0.04" }))
      .toBe("38s · 2 tools · 1.1k tokens · $0.04");
  });
});
