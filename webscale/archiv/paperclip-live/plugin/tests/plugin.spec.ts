import { describe, expect, it } from "vitest";
import { createTestHarness } from "@paperclipai/plugin-sdk/testing";
import manifest from "../src/manifest.js";
import plugin from "../src/worker.js";

describe("plugin skeleton", () => {
  it("requests the Live tab capability and the capabilities of the worker features (ADR 0001, ADR 0002)", () => {
    expect(manifest.capabilities).toEqual([
      "ui.detailTab.register",
      "ui.action.register",
      "events.subscribe",
      "issues.read",
      "issue.comments.read",
      "issue.comments.create",
      "agents.read",
      "agents.invoke",
    ]);
  });

  it("declares the Live tab and panel on issues and the Kanban default overlay", () => {
    expect(manifest.ui?.slots).toEqual([
      {
        type: "detailTab",
        id: "live",
        displayName: "Live",
        exportName: "LiveTab",
        entityTypes: ["issue"],
      },
      {
        type: "taskDetailView",
        id: "live-panel",
        displayName: "Live",
        exportName: "LivePanel",
        entityTypes: ["issue"],
      },
      {
        type: "appShellOverlay",
        id: "kanban-default",
        displayName: "Kanban als Standard",
        exportName: "KanbanDefault",
      },
    ]);
  });

  it("starts with the declared capabilities and reports healthy", async () => {
    const harness = createTestHarness({ manifest });
    await plugin.definition.setup(harness.ctx);
    await expect(plugin.definition.onHealth?.()).resolves.toMatchObject({ status: "ok" });
  });
});
