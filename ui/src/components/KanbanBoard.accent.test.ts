import { describe, expect, it } from "vitest";
import { kanbanCardAccentStyle } from "./KanbanBoard";

describe("kanbanCardAccentStyle", () => {
  const agents = [{ id: "a1", appearance: { schemaVersion: 1 as const, characterVersion: "cap-v1" as const, paletteId: "deep-tide" as const } }];

  it("marks a card with its assignee's accent", () => {
    expect(kanbanCardAccentStyle({ assigneeAgentId: "a1" }, agents)).toEqual({ borderLeftColor: "var(--agent-accent-deep-tide)" });
  });

  it("leaves cards without an agent assignee unmarked", () => {
    expect(kanbanCardAccentStyle({ assigneeAgentId: null }, agents)).toBeUndefined();
  });

  it("still marks a card whose agent is not loaded yet, from its id", () => {
    expect(kanbanCardAccentStyle({ assigneeAgentId: "zz" }, [])?.borderLeftColor).toMatch(/^var\(--agent-accent-[a-z-]+\)$/);
  });
});
