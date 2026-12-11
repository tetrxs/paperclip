import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_TASK_LAYOUT, loadTaskLayout, saveTaskLayout, taskLayoutStorageKey } from "./task-layout-preference";

describe("task layout preference", () => {
  beforeEach(() => localStorage.clear());

  it("opens the Tasks page as a Kanban board by default", () => {
    expect(DEFAULT_TASK_LAYOUT).toBe("board");
    expect(loadTaskLayout(taskLayoutStorageKey("company-1"))).toBe("board");
  });

  it("remembers the layout the person picked, per company", () => {
    saveTaskLayout(taskLayoutStorageKey("company-1"), "list");
    expect(loadTaskLayout(taskLayoutStorageKey("company-1"))).toBe("list");
    expect(loadTaskLayout(taskLayoutStorageKey("company-2"))).toBe("board");
  });

  it("ignores unknown stored values", () => {
    localStorage.setItem(taskLayoutStorageKey("company-1"), "grid");
    expect(loadTaskLayout(taskLayoutStorageKey("company-1"))).toBe("board");
  });
});
