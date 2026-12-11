// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it } from "vitest";
import { TaskChatToolCard } from "./TaskChatToolCard";
import type { TaskChatToolItem } from "./task-chat-model";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const item = (overrides: Partial<TaskChatToolItem>): TaskChatToolItem => ({
  id: "run:tool:1", kind: "tool", name: "Create page", rawName: "mcp__notion__create_page", status: "completed", target: "Weekly plan", detail: "{}", ...overrides,
});

let container: HTMLDivElement | null = null;
function render(tool: TaskChatToolItem) {
  container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(
    <QueryClientProvider client={new QueryClient()}>
      <TaskChatToolCard item={tool} />
    </QueryClientProvider>,
  ));
  return container;
}

describe("TaskChatToolCard result chip", () => {
  afterEach(() => { container?.remove(); container = null; });

  it("names the connector and that its action worked", () => {
    const chip = render(item({})).querySelector("[data-tool-result-chip]");
    expect(chip?.getAttribute("data-tool-result-chip")).toBe("connector");
    expect(chip?.textContent).toBe("Notion · done");
  });

  it("marks a failed connector action", () => {
    const chip = render(item({ status: "failed" })).querySelector("[data-tool-result-chip]");
    expect(chip?.getAttribute("data-tone")).toBe("failure");
    expect(chip?.textContent).toBe("Notion · failed");
  });

  it("shows no chip while the call is running", () => {
    expect(render(item({ status: "in_progress" })).querySelector("[data-tool-result-chip]")).toBeNull();
  });
});
