import { describe, expect, it } from "vitest";
import type { TranscriptEntry } from "../adapters";
import { liveStepFromTranscript } from "./live-step";

const ts = "2026-12-11T10:00:00.000Z";

describe("liveStepFromTranscript", () => {
  it("describes a shell command by its command line", () => {
    const step = liveStepFromTranscript([
      { kind: "tool_call", ts, name: "Bash", input: { command: "pnpm test --filter ui" } },
    ]);
    expect(step?.text).toMatch(/pnpm test --filter ui/);
    expect(step?.family).toBe("terminal");
  });

  it("describes a file edit by its path", () => {
    const step = liveStepFromTranscript([
      { kind: "tool_call", ts, name: "Edit", input: { file_path: "src/api.ts", old_string: "a", new_string: "b" } },
    ]);
    expect(step?.text).toMatch(/src\/api\.ts/);
    expect(step?.family).toBe("edit");
  });

  it("names the connector of an MCP tool", () => {
    const step = liveStepFromTranscript([
      { kind: "tool_call", ts, name: "mcp__notion__create_page", input: { title: "Weekly plan" } },
    ]);
    expect(step?.text).toMatch(/Notion/);
    expect(step?.text).toMatch(/Weekly plan/);
  });

  it("falls back to the latest assistant text when no tool ran after it", () => {
    const step = liveStepFromTranscript([
      { kind: "tool_call", ts, name: "Bash", input: { command: "ls" } },
      { kind: "tool_result", ts, toolUseId: "t1", content: "ok", isError: false },
      { kind: "assistant", ts, text: "Now drafting   the\nnewsletter intro." },
    ]);
    expect(step).toEqual({ text: "Now drafting the newsletter intro.", family: "text" });
  });

  it("uses the most recent tool call", () => {
    const step = liveStepFromTranscript([
      { kind: "assistant", ts, text: "Looking around." },
      { kind: "tool_call", ts, name: "Read", input: { file_path: "README.md" } },
    ]);
    expect(step?.text).toMatch(/README\.md/);
  });

  it("clips long text to one short line", () => {
    const step = liveStepFromTranscript([{ kind: "assistant", ts, text: "word ".repeat(80) }]);
    expect(step!.text.length).toBeLessThanOrEqual(90);
    expect(step!.text.endsWith("…")).toBe(true);
  });

  it("returns null without a step", () => {
    expect(liveStepFromTranscript([])).toBeNull();
    expect(liveStepFromTranscript(undefined)).toBeNull();
    const onlyNoise: TranscriptEntry[] = [
      { kind: "init", ts, model: "m", sessionId: "s" },
      { kind: "stderr", ts, text: "warning" },
    ];
    expect(liveStepFromTranscript(onlyNoise)).toBeNull();
  });
});

describe("liveStepsByIssue", () => {
  it("keeps the newest running run per issue and skips runs without a step", async () => {
    const { liveStepsByIssue } = await import("./live-step");
    const steps = liveStepsByIssue(
      [
        { id: "old", issueId: "i1", status: "running", createdAt: "2026-12-11T09:00:00.000Z" },
        { id: "new", issueId: "i1", status: "running", createdAt: "2026-12-11T10:00:00.000Z" },
        { id: "quiet", issueId: "i2", status: "running", createdAt: "2026-12-11T10:00:00.000Z" },
        { id: "done", issueId: "i3", status: "succeeded", createdAt: "2026-12-11T10:00:00.000Z" },
        { id: "loose", issueId: null, status: "running", createdAt: "2026-12-11T10:00:00.000Z" },
      ],
      new Map<string, TranscriptEntry[]>([
        ["old", [{ kind: "assistant", ts, text: "old step" }]],
        ["new", [{ kind: "assistant", ts, text: "new step" }]],
        ["quiet", []],
        ["done", [{ kind: "assistant", ts, text: "finished" }]],
        ["loose", [{ kind: "assistant", ts, text: "no issue" }]],
      ]),
    );
    expect([...steps.entries()]).toEqual([["i1", { text: "new step", family: "text" }]]);
  });
});
