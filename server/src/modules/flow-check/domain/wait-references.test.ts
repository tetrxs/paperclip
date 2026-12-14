import { describe, expect, it } from "vitest";
import { findWaitReferences, hasWaitReference } from "./wait-references.js";

describe("findWaitReferences", () => {
  it("finds tasks the text says it waits for, in German and English", () => {
    expect(findWaitReferences("Startet nach WEB-26.", "WEB")).toEqual(["WEB-26"]);
    expect(findWaitReferences("Start after web-26 and WEB-27 are done", "WEB")).toEqual(["WEB-26", "WEB-27"]);
    expect(findWaitReferences("Blocked by #26", "WEB")).toEqual(["WEB-26"]);
    expect(findWaitReferences("Wartet auf WEB-3, sobald WEB-4 fertig ist.", "WEB")).toEqual(["WEB-3", "WEB-4"]);
    expect(findWaitReferences("Depends on WEB-12; waits for WEB-13.", "WEB")).toEqual(["WEB-12", "WEB-13"]);
  });

  it("ignores mentions that do not say the task waits", () => {
    expect(findWaitReferences("Siehe WEB-26 für Hintergrund.", "WEB")).toEqual([]);
    expect(findWaitReferences("Follow-up to WEB-26.", "WEB")).toEqual([]);
    expect(findWaitReferences("After the review, post it.", "WEB")).toEqual([]);
  });

  it("ignores identifiers of another company prefix", () => {
    expect(findWaitReferences("nach LAB-5", "WEB")).toEqual([]);
  });

  it("names each task once and handles empty text", () => {
    expect(findWaitReferences("nach WEB-1, nach WEB-1", "WEB")).toEqual(["WEB-1"]);
    expect(findWaitReferences(null, "WEB")).toEqual([]);
  });
});

describe("hasWaitReference", () => {
  it("spots a wait before the company prefix is known", () => {
    expect(hasWaitReference("Startet nach WEB-26.")).toBe(true);
    expect(hasWaitReference("blocked by #4")).toBe(true);
    expect(hasWaitReference("Siehe WEB-26.")).toBe(false);
    expect(hasWaitReference("Monitor the deploy")).toBe(false);
    expect(hasWaitReference(undefined)).toBe(false);
  });
});
