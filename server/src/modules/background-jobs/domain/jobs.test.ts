import { describe, expect, it } from "vitest";
import { clampTimeoutSec, jobsToStart, outputTail, statusForExit, MAX_JOB_TIMEOUT_SEC, DEFAULT_JOB_TIMEOUT_SEC } from "./jobs.js";

describe("background job domain", () => {
  it("reads a process end as a job status", () => {
    expect(statusForExit({ exitCode: 0, timedOut: false })).toBe("succeeded");
    expect(statusForExit({ exitCode: 2, timedOut: false })).toBe("failed");
    expect(statusForExit({ exitCode: null, timedOut: false })).toBe("failed");
    expect(statusForExit({ exitCode: 143, timedOut: true })).toBe("timed_out");
  });

  it("keeps the last lines of the output within the size cap", () => {
    const text = Array.from({ length: 100 }, (_, i) => `line ${i}`).join("\n") + "\n\n";
    const tail = outputTail(text, 3);
    expect(tail).toBe("line 97\nline 98\nline 99");
    expect(outputTail("x".repeat(10_000), 40, 100)).toHaveLength(100);
  });

  it("bounds the timeout", () => {
    expect(clampTimeoutSec(undefined)).toBe(DEFAULT_JOB_TIMEOUT_SEC);
    expect(clampTimeoutSec(0)).toBe(1);
    expect(clampTimeoutSec(10 ** 9)).toBe(MAX_JOB_TIMEOUT_SEC);
    expect(clampTimeoutSec(90.7)).toBe(90);
  });

  it("starts the oldest queued jobs up to the limit", () => {
    const at = (s: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, s));
    const queued = [{ id: "c", createdAt: at(3) }, { id: "a", createdAt: at(1) }, { id: "b", createdAt: at(2) }];
    expect(jobsToStart(queued, 0, 2).map((j) => j.id)).toEqual(["a", "b"]);
    expect(jobsToStart(queued, 2, 2)).toEqual([]);
    expect(jobsToStart(queued, 5, 2)).toEqual([]);
  });
});
