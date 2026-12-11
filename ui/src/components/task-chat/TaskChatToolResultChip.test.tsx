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

  it("shows connector actions that change something directly in the thread", () => {
    const html = renderToStaticMarkup(
      <TaskChatInlineChanges changes={collectInlineChanges([
        tool({ id: "r:tool:2", name: "Create page", rawName: "mcp__notion__create_page", target: "Release notes", detail: "{\"id\":\"p7\"}" }),
        tool({ id: "r:tool:3", name: "Search", rawName: "mcp__notion__search", target: "release", detail: "[]" }),
        tool({ id: "r:tool:4", name: "Send email", rawName: "mcp__gmail__send_email", target: "team@example.com", detail: "403 insufficient permissions\nretry later", status: "failed" }),
      ])} />,
    );
    expect(html.match(/data-testid="task-chat-inline-connector"/g)).toHaveLength(2);
    expect(html).toContain("Create page");
    expect(html).toContain("Notion · done");
    expect(html).not.toContain("release</");
    expect(html).toContain("Gmail · failed");
    expect(html).toContain("403 insufficient permissions");
    expect(html).not.toContain("retry later");
  });

  it("also shows a failed read, because a failure always matters", () => {
    const changes = collectInlineChanges([
      tool({ name: "Search", rawName: "mcp__notion__search", target: "q", detail: "timeout", status: "failed" }),
    ]);
    expect(changes.map((change) => change.kind)).toEqual(["connector"]);
  });
});
