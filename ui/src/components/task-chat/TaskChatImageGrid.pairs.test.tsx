// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { IssueAttachment } from "@paperclipai/shared";
import { TaskChatImageGrid } from "./TaskChatImageGrid";
import type { TaskChatMaterializedResourceItem } from "./task-chat-model";

function item(filename: string): TaskChatMaterializedResourceItem {
  const attachment = {
    id: filename,
    companyId: "c",
    issueId: "i",
    issueCommentId: null,
    originatingRunId: "run-1",
    assetId: `asset-${filename}`,
    provider: "local_disk",
    objectKey: filename,
    contentType: "image/png",
    byteSize: 1000,
    sha256: "x",
    originalFilename: filename,
    createdByAgentId: "mia",
    createdByUserId: null,
    createdAt: new Date("2026-12-11T10:00:00Z"),
    updatedAt: new Date("2026-12-11T10:00:00Z"),
    contentPath: `/api/attachments/${filename}/content`,
  } satisfies IssueAttachment;
  return { id: `r-${filename}`, kind: "protocol", surface: "resource", resourceKind: "attachment", title: filename, subtitle: "", href: null, attachment };
}

function render(items: TaskChatMaterializedResourceItem[]) {
  document.body.innerHTML = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <TaskChatImageGrid items={items} />
    </QueryClientProvider>,
  );
}

describe("TaskChatImageGrid before/after", () => {
  it("puts two versions of one image under a slider and keeps the rest as tiles", () => {
    render([item("screenshot-dashboard.png"), item("banner-v1.png"), item("banner-v2.png")]);
    const sliders = document.querySelectorAll("[data-before-after]");
    expect(sliders).toHaveLength(1);
    expect(sliders[0].querySelector("input[type=range]")?.getAttribute("aria-label")).toBe("Compare banner-v1.png with banner-v2.png");
    const tiles = [...document.querySelectorAll("[data-image-tile]")].map((tile) => tile.getAttribute("data-image-tile"));
    expect(tiles).toEqual(["screenshot-dashboard.png"]);
    expect(document.querySelector("[data-testid=task-chat-image-grid]")?.getAttribute("aria-label")).toBe("3 images");
  });

  it("shows tiles only when nothing pairs", () => {
    render([item("a.png"), item("b.png")]);
    expect(document.querySelector("[data-before-after]")).toBeNull();
    expect(document.querySelectorAll("[data-image-tile]")).toHaveLength(2);
  });
});
