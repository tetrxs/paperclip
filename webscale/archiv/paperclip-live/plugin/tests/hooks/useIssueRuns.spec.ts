// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RunSummary } from "../../src/ui/data/api.js";
import { useIssueRuns } from "../../src/ui/hooks/useIssueRuns.js";

const run = (runId: string, status: string, createdAt: string): RunSummary => ({
  runId, status, agentId: "a1", adapterType: "claude_local", startedAt: createdAt, finishedAt: null, createdAt, logBytes: 10, error: null,
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("useIssueRuns", () => {
  it("polls every 5 s only while a run is queued or running", async () => {
    let status = "running";
    const fetchRuns = vi.fn(async () => [run("r1", "succeeded", "2026-12-10T10:00:00Z"), run("r2", status, "2026-12-10T11:00:00Z")]);
    const { result, unmount } = renderHook(() => useIssueRuns("i1", fetchRuns));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(result.current.runs.map((r) => r.runId)).toEqual(["r2", "r1"]);
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(fetchRuns).toHaveBeenCalledTimes(2);
    status = "succeeded";
    await act(() => vi.advanceTimersByTimeAsync(5000));
    await act(() => vi.advanceTimersByTimeAsync(30000));
    expect(fetchRuns).toHaveBeenCalledTimes(3);
    unmount();
  });

  it("can reload after an error", async () => {
    let fail = true;
    const fetchRuns = vi.fn(async () => {
      if (fail) throw new Error("403");
      return [];
    });
    const { result, unmount } = renderHook(() => useIssueRuns("i1", fetchRuns));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(result.current.error?.message).toBe("403");
    fail = false;
    act(() => result.current.reload());
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(result.current.error).toBeNull();
    expect(result.current.loading).toBe(false);
    unmount();
  });

  it("aborts on unmount", async () => {
    let signal: AbortSignal | null = null;
    const fetchRuns = vi.fn((_id: string, s: AbortSignal) => {
      signal = s;
      return new Promise<RunSummary[]>(() => {});
    });
    const { unmount } = renderHook(() => useIssueRuns("i1", fetchRuns));
    await act(() => vi.advanceTimersByTimeAsync(0));
    unmount();
    expect((signal as AbortSignal | null)?.aborted).toBe(true);
  });
});
