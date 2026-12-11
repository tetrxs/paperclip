import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startPoller } from "../../src/ui/hooks/poller.js";

function fakeDocument(state: "visible" | "hidden" = "visible") {
  const listeners = new Set<() => void>();
  return {
    visibilityState: state as DocumentVisibilityState,
    addEventListener: (_type: string, listener: () => void) => {
      listeners.add(listener);
    },
    removeEventListener: (_type: string, listener: () => void) => {
      listeners.delete(listener);
    },
    set(next: "visible" | "hidden") {
      this.visibilityState = next;
      for (const listener of listeners) listener();
    },
    listeners,
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("startPoller", () => {
  it("waits intervalMs between steps that return wait", async () => {
    const task = vi.fn(async () => "wait" as const);
    const poller = startPoller(task, { intervalMs: 2000, doc: null });
    await vi.advanceTimersByTimeAsync(0);
    expect(task).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1999);
    expect(task).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(task).toHaveBeenCalledTimes(2);
    poller.stop();
  });

  it("runs again at once for again and stops for stop", async () => {
    const steps = ["again", "again", "stop"] as const;
    const task = vi.fn(async () => steps[task.mock.calls.length - 1]);
    startPoller(task, { intervalMs: 2000, doc: null });
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(60000);
    expect(task).toHaveBeenCalledTimes(3);
  });

  it("backs off 2, 4, 8 ... up to 30 s on errors and resets after a success", async () => {
    let fail = true;
    const delays: Array<number | null> = [];
    const task = vi.fn(async () => {
      if (fail) throw new Error("503");
      return "wait" as const;
    });
    const poller = startPoller(task, { intervalMs: 2000, doc: null, onRetry: (delay) => delays.push(delay) });
    await vi.advanceTimersByTimeAsync(0);
    for (const wait of [2000, 4000, 8000, 16000, 30000, 30000]) await vi.advanceTimersByTimeAsync(wait);
    expect(delays).toEqual([2000, 4000, 8000, 16000, 30000, 30000, 30000]);
    fail = false;
    await vi.advanceTimersByTimeAsync(30000);
    expect(delays.at(-1)).toBeNull();
    const calls = task.mock.calls.length;
    await vi.advanceTimersByTimeAsync(2000);
    expect(task.mock.calls.length).toBe(calls + 1);
    poller.stop();
  });

  it("pauses while the document is hidden and resumes when it is visible", async () => {
    const doc = fakeDocument();
    const task = vi.fn(async () => "wait" as const);
    const poller = startPoller(task, { intervalMs: 2000, doc: doc as unknown as Document });
    await vi.advanceTimersByTimeAsync(0);
    doc.set("hidden");
    await vi.advanceTimersByTimeAsync(20000);
    expect(task).toHaveBeenCalledTimes(1);
    doc.set("visible");
    await vi.advanceTimersByTimeAsync(0);
    expect(task).toHaveBeenCalledTimes(2);
    poller.stop();
    expect(doc.listeners.size).toBe(0);
  });

  it("aborts the running request on stop", async () => {
    let seen: AbortSignal | null = null;
    const task = vi.fn((signal: AbortSignal) => {
      seen = signal;
      return new Promise<"wait">(() => {});
    });
    const poller = startPoller(task, { intervalMs: 2000, doc: null });
    await vi.advanceTimersByTimeAsync(0);
    poller.stop();
    expect((seen as AbortSignal | null)?.aborted).toBe(true);
  });
});
