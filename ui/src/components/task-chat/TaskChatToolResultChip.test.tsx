// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TaskChatInlineChanges, collectInlineChanges } from "./TaskChatInlineChanges";
import type { TaskChatToolItem } from "./task-chat-model";

const tool = (overrides: Partial<TaskChatToolItem>): TaskChatToolItem => ({
  id: "run:tool:1",
  kind: "tool",
  name: "Bash",
  rawName: "Bash",
  status: "completed",
  ...overrides,
});

describe("result chips in the task chat", () => {
  it("puts a test verdict on the command card", () => {
    const html = renderToStaticMarkup(
      <TaskChatInlineChanges changes={collectInlineChanges([
        tool({ target: "pnpm test", detail: "Test Files  3 passed (3)\n     Tests  1 failed | 11 passed (12)", status: "failed" }),
      ])} />,
    );
    expect(html).toContain('data-tool-result-chip="tests"');
    expect(html).toContain('data-tone="failure"');
    expect(html).toContain("11 passed, 1 failed");
  });

  it("shows no chip on a command without a recognizable result", () => {
    const html = renderToStaticMarkup(
      <TaskChatInlineChanges changes={collectInlineChanges([tool({ target: "pnpm build", detail: "built in 3.1s" })])} />,
    );
    expect(html).not.toContain("data-tool-result-chip");
  });
});
