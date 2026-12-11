// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { parseClaudeStdoutLine } from "@paperclipai/adapter-claude-local/ui";
import type { TranscriptEntry } from "@paperclipai/adapter-utils";
import { TaskChatInlineChanges, collectInlineChanges, INLINE_CHANGES_LIMIT } from "./TaskChatInlineChanges";
import { transcriptToTaskChatItems } from "./transcript-adapter";
import type { TaskChatToolItem, TaskChatTurnChildItem } from "./task-chat-model";

const ts = "2026-12-11T00:00:00.000Z";

function claudeLines(): string[] {
  const toolUse = (id: string, name: string, input: unknown) =>
    JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id, name, input }] } });
  const toolResult = (id: string, content: string, result: unknown, isError = false) =>
    JSON.stringify({
      type: "user",
      message: { content: [{ type: "tool_result", tool_use_id: id, content, is_error: isError }] },
      tool_use_result: result,
    });
  return [
    toolUse("t1", "Edit", { file_path: "/w/src/a.ts", old_string: "1", new_string: "2" }),
    toolResult("t1", "The file /w/src/a.ts has been updated.", {
      filePath: "/w/src/a.ts",
      structuredPatch: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ["-const a = 1;", "+const a = 2;"] }],
    }),
    toolUse("t2", "Bash", { command: "pnpm lint", description: "Lint" }),
    toolResult("t2", "Exit code 1\nsrc/a.ts: error", { stdout: "", stderr: "src/a.ts: error" }, true),
    toolUse("t3", "Bash", { command: "sed -i 's/x/y/' b.yaml c.md" }),
    toolResult("t3", "", {
      stdout: "",
      stderr: "",
      bashEditDiff: {
        files: [
          { filePath: "/w/b.yaml", hunks: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ["-x", "+y"] }] },
          { filePath: "/w/c.md", hunks: [{ oldStart: 3, oldLines: 1, newStart: 3, newLines: 1, lines: ["-x", "+y"] }] },
        ],
      },
    }),
    toolUse("t4", "Read", { file_path: "/w/README.md" }),
    toolResult("t4", "# Readme", { type: "text", file: { filePath: "/w/README.md" } }),
  ];
}

function turnChildren(): TaskChatTurnChildItem[] {
  const entries: TranscriptEntry[] = claudeLines().flatMap((line) => parseClaudeStdoutLine(line, ts));
  return transcriptToTaskChatItems(entries, { runId: "run-1", agentName: "Emil", running: false }) as TaskChatTurnChildItem[];
}

describe("inline file changes and commands", () => {
  it("lists edits, commands and files changed by commands in order, and leaves out reads", () => {
    const changes = collectInlineChanges(turnChildren());
    expect(changes.map((change) => (change.kind === "file" ? `file ${change.path}` : change.kind === "command" ? `command ${change.command}` : `connector ${change.action}`))).toEqual([
      "file /w/src/a.ts",
      "command pnpm lint",
      "command sed -i 's/x/y/' b.yaml c.md",
      "file /w/b.yaml",
      "file /w/c.md",
    ]);
    const lint = changes[1];
    expect(lint).toMatchObject({ kind: "command", status: "failed", exitCode: 1, output: "src/a.ts: error" });
    expect(changes[3]).toMatchObject({ kind: "file", added: 1, removed: 1 });
    expect(changes[4]).toMatchObject({ kind: "file", lines: [{ kind: "hunk" }, { kind: "remove", text: "x" }, { kind: "add", text: "y" }] });
  });

  it("renders the diff and the command output without opening anything", () => {
    const html = renderToStaticMarkup(<TaskChatInlineChanges changes={collectInlineChanges(turnChildren())} />);
    expect(html).toContain("const a = 2;");
    expect(html).toContain("$ pnpm lint");
    expect(html).toContain("src/a.ts: error");
    expect(html).toContain('data-status="failed"');
    expect(html).toContain("exit 1");
    expect(html).not.toContain("Exit code 1");
    expect(html.match(/data-testid="task-chat-inline-file"/g)).toHaveLength(3);
  });

  it("keeps long turns short by hiding older changes behind one control", () => {
    const tool = (i: number): TaskChatToolItem => ({ id: `t${i}`, kind: "tool", name: "Bash", rawName: "Bash", status: "completed", target: `echo ${i}` });
    const changes = collectInlineChanges(Array.from({ length: INLINE_CHANGES_LIMIT + 5 }, (_, i) => tool(i)));
    const html = renderToStaticMarkup(<TaskChatInlineChanges changes={changes} />);
    expect(html).toContain("Show 5 earlier changes");
    expect(html).not.toContain("$ echo 4<");
    expect(html).toContain("$ echo 5<");
  });
});
