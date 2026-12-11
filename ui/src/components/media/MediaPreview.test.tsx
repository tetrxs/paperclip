// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { BeforeAfterSlider } from "./BeforeAfterSlider";
import { PdfPreview, VideoPreview } from "./InlinePreviews";

const before = { contentPath: "/api/attachments/a/content", filename: "banner-v1.png" };
const after = { contentPath: "/api/attachments/b/content", filename: "banner-v2.png" };

describe("BeforeAfterSlider", () => {
  it("shows both versions with a labelled slider in the middle", () => {
    document.body.innerHTML = renderToStaticMarkup(<BeforeAfterSlider before={before} after={after} />);
    const root = document.querySelector("[data-before-after]") as HTMLElement;
    expect(root).not.toBeNull();
    const imgs = [...root.querySelectorAll("img")].map((img) => img.getAttribute("src"));
    expect(imgs).toEqual(expect.arrayContaining([before.contentPath, after.contentPath]));
    const slider = root.querySelector("input[type=range]") as HTMLInputElement;
    expect(slider.getAttribute("aria-label")).toBe("Compare banner-v1.png with banner-v2.png");
    expect(slider.getAttribute("value")).toBe("50");
    expect(root.querySelector("[data-before-layer]")?.getAttribute("style")).toContain("inset(0 50% 0 0)");
    expect(root.textContent).toContain("banner-v1.png");
    expect(root.textContent).toContain("banner-v2.png");
  });

  it("moves the divider when the slider changes", async () => {
    const host = document.createElement("div");
    document.body.replaceChildren(host);
    const root = createRoot(host);
    await act(async () => root.render(<BeforeAfterSlider before={before} after={after} />));
    const slider = host.querySelector("input[type=range]") as HTMLInputElement;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setValue.call(slider, "20");
      slider.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(host.querySelector("[data-before-layer]")?.getAttribute("style")).toContain("inset(0 80% 0 0)");
    await act(async () => root.unmount());
  });
});

describe("inline previews", () => {
  it("embeds the first page of a PDF with a link as fallback", () => {
    document.body.innerHTML = renderToStaticMarkup(<PdfPreview contentPath="/api/attachments/p/content" filename="bericht.pdf" />);
    const object = document.querySelector("[data-pdf-preview] object") as HTMLObjectElement;
    expect(object.getAttribute("type")).toBe("application/pdf");
    expect(object.getAttribute("data")).toBe("/api/attachments/p/content#page=1&view=FitH&toolbar=0");
    expect(object.getAttribute("aria-label")).toBe("Preview of bericht.pdf");
    expect(object.querySelector("a")?.getAttribute("href")).toBe("/api/attachments/p/content");
  });

  it("plays a video in place without loading the whole file", () => {
    document.body.innerHTML = renderToStaticMarkup(<VideoPreview contentPath="/api/attachments/v/content" filename="clip.mp4" />);
    const video = document.querySelector("[data-video-preview] video") as HTMLVideoElement;
    expect(video.getAttribute("src")).toBe("/api/attachments/v/content");
    expect(video.hasAttribute("controls")).toBe(true);
    expect(video.getAttribute("preload")).toBe("metadata");
    expect(video.getAttribute("aria-label")).toBe("clip.mp4");
  });
});
