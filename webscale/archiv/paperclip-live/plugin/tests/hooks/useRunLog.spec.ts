// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRunLog } from "../../src/ui/hooks/useRunLog.js";

const log = readFileSync(resolve(process.cwd(), "tests/fixtures/claude-edit-write.ndjson"), "utf8");

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("useRunLog", () => {
  it("polls an active run every 2 s from the next offset", async () => {
    const offsets: number[] = [];
    const half = log.indexOf("\n", Math.floor(log.length / 2)) + 1;
    const pages = [{ content: log.slice(0, half), nextOffset: half }, { content: "", nextOffset: half }, { content: log.slice(half), nextOffset: log.length }];
    const fetchLog = vi.fn(async (offset: number) => {
      offsets.push(offset);
      return pages[offsets.length - 1] ?? { content: "", nextOffset: offset };
    });
    const { result, unmount } = renderHook(() => useRunLog("r1", true, { fetchLog }));
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(offsets).toEqual([0, half]);
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(offsets).toEqual([0, half, half, log.length]);
    expect(result.current.events.some((event) => event.kind === "command")).toBe(true);
    expect(result.current.loading).toBe(false);
    unmount();
  });

  it("reads a finished run once until its end", async () => {
    const fetchLog = vi.fn(async (offset: number) => (offset === 0 ? { content: log, nextOffset: log.length } : { content: "", nextOffset: offset }));
    const { result, unmount } = renderHook(() => useRunLog("r1", false, { fetchLog, logBytes: log.length }));
    await act(() => vi.advanceTimersByTimeAsync(0));
    await act(() => vi.advanceTimersByTimeAsync(60000));
    expect(fetchLog).toHaveBeenCalledTimes(1);
    expect(result.current.events.length).toBeGreaterThan(3);
    unmount();
  });

  it("does nothing while disabled", async () => {
    const fetchLog = vi.fn();
    renderHook(() => useRunLog("r1", false, { fetchLog, enabled: false }));
    await act(() => vi.advanceTimersByTimeAsync(10000));
    expect(fetchLog).not.toHaveBeenCalled();
  });

  it("reports errors and the next retry", async () => {
    const fetchLog = vi.fn(async () => {
      throw new Error("503");
    });
    const { result, unmount } = renderHook(() => useRunLog("r1", true, { fetchLog }));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(result.current.error?.message).toBe("503");
    expect(result.current.retryInMs).toBe(2000);
    unmount();
  });
});
