import { describe, expect, it } from "vitest";
import { parseClaudeStdoutLine } from "./parse-stdout.js";
import { MAX_DIFF_LINES_PER_FILE } from "./edit-diffs.js";

const ts = "2026-12-11T00:00:00.000Z";

function toolResult(toolUseResult: unknown, content = "ok") {
  return JSON.stringify({
    type: "user",
    message: { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_1", content }] },
    tool_use_result: toolUseResult,
  });
}

function diffs(line: string) {
  return parseClaudeStdoutLine(line, ts).filter((entry) => entry.kind === "diff");
}

describe("parseClaudeStdoutLine file changes", () => {
  it("emits the structured patch of an Edit as diff lines for that tool call", () => {
    const entries = parseClaudeStdoutLine(
      toolResult({
        filePath: "/work/src/greeting.ts",
        structuredPatch: [
          { oldStart: 1, oldLines: 3, newStart: 1, newLines: 3, lines: [" export function greet() {", '-  return "Hallo";', "+  return `Hallo ${name}`;", " }"] },
        ],
      }),
      ts,
    );
    expect(entries[0]).toMatchObject({ kind: "tool_result", toolUseId: "toolu_1" });
    expect(entries.slice(1)).toEqual([
      { kind: "diff", ts, changeType: "file_header", text: "/work/src/greeting.ts", toolUseId: "toolu_1", additions: 1, deletions: 1 },
      { kind: "diff", ts, changeType: "hunk", text: "@@ -1,3 +1,3 @@", toolUseId: "toolu_1" },
      { kind: "diff", ts, changeType: "context", text: "export function greet() {", toolUseId: "toolu_1" },
      { kind: "diff", ts, changeType: "remove", text: '  return "Hallo";', toolUseId: "toolu_1" },
      { kind: "diff", ts, changeType: "add", text: "  return `Hallo ${name}`;", toolUseId: "toolu_1" },
      { kind: "diff", ts, changeType: "context", text: "}", toolUseId: "toolu_1" },
    ]);
  });

  it("shows a file created by Write as added lines", () => {
    const lines = diffs(toolResult({ type: "create", filePath: "/work/a.txt", content: "eins\nzwei\n", structuredPatch: [] }));
    expect(lines.map((entry) => entry.kind === "diff" && [entry.changeType, entry.text])).toEqual([
      ["file_header", "/work/a.txt"],
      ["hunk", "@@ -0,0 +1,2 @@"],
      ["add", "eins"],
      ["add", "zwei"],
    ]);
  });

  it("emits every file a Bash command changed", () => {
    const lines = diffs(
      toolResult({
        stdout: "",
        stderr: "",
        bashEditDiff: {
          files: [
            { filePath: "/work/config/app.yaml", hunks: [{ oldStart: 2, oldLines: 1, newStart: 2, newLines: 1, lines: ["-version: 1", "+version: 2"] }] },
            { filePath: "/work/docs/notes.md", created: true, hunks: [{ oldStart: 0, oldLines: 0, newStart: 1, newLines: 1, lines: ["+Neue Notiz"] }] },
          ],
        },
      }),
    );
    const headers = lines.filter((entry) => entry.kind === "diff" && entry.changeType === "file_header");
    expect(headers).toEqual([
      { kind: "diff", ts, changeType: "file_header", text: "/work/config/app.yaml", toolUseId: "toolu_1", additions: 1, deletions: 1 },
      { kind: "diff", ts, changeType: "file_header", text: "/work/docs/notes.md", toolUseId: "toolu_1", additions: 1, deletions: 0 },
    ]);
    expect(lines).toHaveLength(2 + 2 + 2 + 1);
  });

  it("shows only path and counts for secret files", () => {
    const lines = diffs(
      toolResult({ filePath: "/work/.env", structuredPatch: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ["-TOKEN=a", "+TOKEN=b"] }] }),
    );
    expect(lines).toEqual([
      { kind: "diff", ts, changeType: "file_header", text: "/work/.env", toolUseId: "toolu_1", additions: 1, deletions: 1 },
    ]);
  });

  it("bounds very long patches and marks them truncated", () => {
    const body = Array.from({ length: MAX_DIFF_LINES_PER_FILE + 50 }, (_, i) => `+line ${i}`);
    const lines = diffs(toolResult({ filePath: "/work/big.ts", structuredPatch: [{ oldStart: 0, oldLines: 0, newStart: 1, newLines: body.length, lines: body }] }));
    expect(lines.filter((entry) => entry.kind === "diff" && entry.changeType === "add")).toHaveLength(MAX_DIFF_LINES_PER_FILE);
    expect(lines.at(-1)).toMatchObject({ changeType: "truncation" });
    expect(lines[0]).toMatchObject({ changeType: "file_header", additions: body.length });
  });

  it("adds nothing for results without file changes", () => {
    expect(diffs(toolResult({ stdout: "hi", stderr: "", interrupted: false }))).toEqual([]);
    expect(diffs(toolResult(undefined))).toEqual([]);
  });
});
