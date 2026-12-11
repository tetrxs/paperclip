import { describe, expect, it } from "vitest";
import { pairBeforeAfter } from "./media-pairs";

const img = (filename: string) => ({ id: filename, filename });

describe("pairBeforeAfter", () => {
  it("pairs versions whose names differ only by a version marker", () => {
    const { pairs, rest } = pairBeforeAfter([img("banner-v1.png"), img("banner-v2.png")]);
    expect(pairs).toEqual([{ before: img("banner-v1.png"), after: img("banner-v2.png") }]);
    expect(rest).toEqual([]);
  });

  it("understands before/after, vorher/nachher and old/new in any order", () => {
    const { pairs } = pairBeforeAfter([
      img("Landing_after.jpg"),
      img("landing_before.jpg"),
      img("rechnung nachher.png"),
      img("rechnung vorher.png"),
      img("logo.old.webp"),
      img("logo.new.webp"),
    ]);
    expect(pairs.map((p) => [p.before.filename, p.after.filename])).toEqual([
      ["landing_before.jpg", "Landing_after.jpg"],
      ["rechnung vorher.png", "rechnung nachher.png"],
      ["logo.old.webp", "logo.new.webp"],
    ]);
  });

  it("keeps unrelated images, in order, and does not pair across different names", () => {
    const { pairs, rest } = pairBeforeAfter([
      img("screenshot-dashboard.png"),
      img("banner-v1.png"),
      img("poster-v2.png"),
      img("overview.png"),
    ]);
    expect(pairs).toEqual([]);
    expect(rest.map((r) => r.filename)).toEqual(["screenshot-dashboard.png", "banner-v1.png", "poster-v2.png", "overview.png"]);
  });

  it("compares the two newest versions and leaves older ones as plain images", () => {
    const { pairs, rest } = pairBeforeAfter([img("post-v1.png"), img("post-v3.png"), img("post-v2.png")]);
    expect(pairs.map((p) => [p.before.filename, p.after.filename])).toEqual([["post-v2.png", "post-v3.png"]]);
    expect(rest.map((r) => r.filename)).toEqual(["post-v1.png"]);
  });

  it("does not treat words that merely contain a marker as versions", () => {
    const { pairs } = pairBeforeAfter([img("renewal.png"), img("reold.png"), img("aftermath.png"), img("beforehand.png")]);
    expect(pairs).toEqual([]);
  });

  it("does not pair a duplicate upload of the same version", () => {
    const { pairs, rest } = pairBeforeAfter([img("chart-before.png"), img("chart-before.png")]);
    expect(pairs).toEqual([]);
    expect(rest).toHaveLength(2);
  });

  it("does not pair images with different file types", () => {
    const { pairs } = pairBeforeAfter([img("photo-before.png"), img("photo-after.svg")]);
    expect(pairs).toEqual([]);
  });
});
