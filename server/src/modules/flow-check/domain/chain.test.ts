import { describe, expect, it } from "vitest";
import { findEndLinks, type ChainNode } from "./chain.js";

function graph(entries: Array<[string, string, string[]]>) {
  return new Map<string, ChainNode>(entries.map(([id, status, blockerIds]) => [id, { id, status, blockerIds }]));
}

describe("findEndLinks", () => {
  it("returns an open task without open blockers as its own end link", () => {
    expect(findEndLinks(["a"], graph([["a", "todo", []]]))).toEqual(["a"]);
  });

  it("walks down a chain to the last open blocker", () => {
    const nodes = graph([["c", "blocked", ["b"]], ["b", "blocked", ["a"]], ["a", "in_progress", []]]);
    expect(findEndLinks(["c"], nodes)).toEqual(["a"]);
  });

  it("ignores closed blockers", () => {
    const nodes = graph([["b", "blocked", ["a", "x"]], ["a", "done", []], ["x", "todo", []]]);
    expect(findEndLinks(["b"], nodes)).toEqual(["x"]);
  });

  it("names every end link of a branching chain once", () => {
    const nodes = graph([["d", "blocked", ["b", "c"]], ["b", "blocked", ["a"]], ["c", "blocked", ["a"]], ["a", "todo", []]]);
    expect(findEndLinks(["d"], nodes)).toEqual(["a"]);
    const two = graph([["d", "blocked", ["b", "c"]], ["b", "todo", []], ["c", "todo", []]]);
    expect(findEndLinks(["d"], two).sort()).toEqual(["b", "c"]);
  });

  it("stops in a cycle without an end link", () => {
    const nodes = graph([["a", "blocked", ["b"]], ["b", "blocked", ["a"]]]);
    expect(findEndLinks(["a"], nodes)).toEqual([]);
  });

  it("stops at the depth limit", () => {
    const entries: Array<[string, string, string[]]> = [];
    for (let i = 0; i < 30; i++) entries.push([`n${i}`, i === 29 ? "todo" : "blocked", i === 29 ? [] : [`n${i + 1}`]]);
    expect(findEndLinks(["n0"], graph(entries), 10)).toEqual([]);
    expect(findEndLinks(["n0"], graph(entries), 40)).toEqual(["n29"]);
  });

  it("skips closed or unknown start tasks", () => {
    expect(findEndLinks(["a", "z"], graph([["a", "done", []]]))).toEqual([]);
  });
});
