import { describe, expect, it } from "vitest";
import { formatClock, formatDuration, formatNumber, formatStart, plural } from "../../src/ui/components/format.js";
import { highlightLine, languageFor } from "../../src/ui/components/highlight.js";
import { runState, summarize } from "../../src/ui/components/summary.js";
import type { LiveEvent } from "../../src/ui/model/events.js";

describe("format", () => {
  it("formats numbers, durations and clocks in German", () => {
    expect(formatNumber(12480)).toBe("12.480");
    expect(formatDuration(3900)).toBe("3,9 Sek.");
    expect(formatDuration(42000)).toBe("42 Sek.");
    expect(formatDuration(171000)).toBe("2 Min. 51 Sek.");
    expect(formatDuration(240000)).toBe("4 Min.");
    expect(formatDuration(3_900_000)).toBe("1 Std. 5 Min.");
    expect(formatDuration(null)).toBe("");
    expect(formatClock(134000)).toBe("2:14");
    expect(plural(1, "Zeile", "Zeilen")).toBe("1 Zeile");
    expect(plural(1000, "Zeile", "Zeilen")).toBe("1.000 Zeilen");
  });

  it("says today and yesterday", () => {
    const now = new Date(2026, 11, 11, 10, 0);
    expect(formatStart(new Date(2026, 11, 11, 9, 5).toISOString(), now)).toBe("Heute, 09:05");
    expect(formatStart(new Date(2026, 11, 10, 16, 40).toISOString(), now)).toBe("Gestern, 16:40");
    expect(formatStart(new Date(2026, 11, 1, 8, 0).toISOString(), now)).toBe("01.12., 08:00");
    expect(formatStart(null, now)).toBe("");
  });
});

describe("highlight", () => {
  it("knows languages by file name", () => {
    expect(languageFor("src/a.tsx")).toBe("js");
    expect(languageFor("config/app.yaml")).toBe("yaml");
    expect(languageFor("Dockerfile")).toBe("sh");
    expect(languageFor("README.md")).toBeNull();
  });

  it("colors keywords, strings, numbers and comments only", () => {
    const tokens = highlightLine('const x = "a"; // note 1', "js");
    expect(tokens.filter((token) => token.cls).map((token) => [token.cls, token.text])).toEqual([
      ["tk", "const"],
      ["ts", '"a"'],
      ["tc", "// note 1"],
    ]);
    expect(tokens.map((token) => token.text).join("")).toBe('const x = "a"; // note 1');
    expect(highlightLine("plain text", null)).toEqual([{ text: "plain text", cls: null }]);
  });
});

describe("summary", () => {
  it("sums files, lines and tests of a run", () => {
    const events = [
      { kind: "file", id: "1", ts: "", tool: "Edit", action: "edit", path: "a.ts", hidden: false, hunks: [], status: "done", linesAdded: 2, linesRemoved: 1, charsAdded: 0, charsRemoved: 0 },
      { kind: "file", id: "2", ts: "", tool: "Bash", action: "edit", path: "a.ts", hidden: false, hunks: [], status: "done", linesAdded: 1, linesRemoved: 0, charsAdded: 0, charsRemoved: 0 },
      { kind: "command", id: "3", ts: "", command: "t", description: null, output: "", exitCode: 1, status: "error", tests: { tool: "vitest", passed: 3, failed: 1, skipped: 0 }, durationMs: 1, note: null },
    ] as LiveEvent[];
    expect(summarize(events)).toEqual({ files: 1, linesAdded: 3, linesRemoved: 1, testsPassed: 3, testsFailed: 1, hasTests: true });
  });

  it("maps run statuses", () => {
    expect(["queued", "running", "succeeded", "failed", "timed_out", "cancelled"].map(runState)).toEqual(["queued", "running", "done", "failed", "failed", "cancelled"]);
  });
});
