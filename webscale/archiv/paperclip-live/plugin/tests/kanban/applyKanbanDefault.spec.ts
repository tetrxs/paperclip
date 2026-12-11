import { describe, expect, it } from "vitest";
import { applyKanbanDefault } from "../../src/ui/kanban/applyKanbanDefault.js";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe("applyKanbanDefault", () => {
  it("writes board for both lists of a company that has no stored choice", () => {
    const storage = fakeStorage();
    expect(applyKanbanDefault(storage, "c1")).toEqual(["paperclip:issues-view:c1", "paperclip:project-issues-view:c1"]);
    expect(storage.data.get("paperclip:issues-view:c1")).toBe('{"viewMode":"board"}');
    expect(storage.data.get("paperclip:project-issues-view:c1")).toBe('{"viewMode":"board"}');
  });

  it("does not write when the current envelope exists", () => {
    const storage = fakeStorage({ "paperclip:task-collection:v1:c1:paperclip%3Aissues-view": "{}" });
    expect(applyKanbanDefault(storage, "c1")).toEqual(["paperclip:project-issues-view:c1"]);
    expect(storage.data.has("paperclip:issues-view:c1")).toBe(false);
  });

  it("never changes a stored choice", () => {
    const storage = fakeStorage({ "paperclip:issues-view:c1": '{"viewMode":"list"}' });
    applyKanbanDefault(storage, "c1");
    expect(storage.data.get("paperclip:issues-view:c1")).toBe('{"viewMode":"list"}');
  });

  it("returns nothing and does not throw when storage fails", () => {
    const storage = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(applyKanbanDefault(storage, "c1")).toEqual([]);
  });

  it("encodes the company id in the envelope key", () => {
    const storage = fakeStorage({ "paperclip:task-collection:v1:a%2Fb%20c:paperclip%3Aissues-view": "{}" });
    expect(applyKanbanDefault(storage, "a/b c")).toEqual(["paperclip:project-issues-view:a/b c"]);
  });

  it("does nothing without a company", () => {
    const storage = fakeStorage();
    expect(applyKanbanDefault(storage, "")).toEqual([]);
    expect(storage.data.size).toBe(0);
  });
});
