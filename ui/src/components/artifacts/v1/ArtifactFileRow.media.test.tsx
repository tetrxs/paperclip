// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ArtifactFileRow } from "./ArtifactFileRow";
import type { FileRowSource } from "./adapters";

vi.mock("@/lib/router", () => ({
  Link: ({ to, children, ...rest }: { to: string; children: React.ReactNode }) => <a href={to} {...rest}>{children}</a>,
}));

const source = (filename: string, contentType: string): FileRowSource => ({
  id: filename,
  attachmentId: filename,
  filename,
  contentType,
  contentPath: `/api/attachments/${filename}/content`,
  openPath: `/api/attachments/${filename}/content`,
  downloadPath: `/api/attachments/${filename}/content?download=1`,
  byteSize: 2048,
});

function render(file: FileRowSource) {
  document.body.innerHTML = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <ArtifactFileRow subject={{ kind: "file", title: file.filename }} source={file} />
    </QueryClientProvider>,
  );
}

describe("ArtifactFileRow media previews", () => {
  it("shows a PDF's first page under the row", () => {
    render(source("bericht.pdf", "application/pdf"));
    expect(document.querySelector("[data-pdf-preview] object")?.getAttribute("data")).toContain("/api/attachments/bericht.pdf/content");
  });

  it("plays a video in place", () => {
    render(source("clip.mp4", "video/mp4"));
    expect(document.querySelector("[data-video-preview] video")?.getAttribute("src")).toBe("/api/attachments/clip.mp4/content");
  });

  it("keeps other files as a plain row", () => {
    render(source("notes.zip", "application/zip"));
    expect(document.querySelector("[data-pdf-preview], [data-video-preview]")).toBeNull();
  });
});
