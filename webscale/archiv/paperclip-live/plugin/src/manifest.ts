import type { PaperclipPluginManifestV1 } from "@paperclipai/plugin-sdk";
import { workerFeatureCapabilities } from "./features/index.js";

// Capabilities and slots follow docs/adr/0001-live-datenquelle-slots-kanban.md
// (Live tab, Kanban default K1), docs/adr/0003-live-panel-im-aufgabenverlauf.md (Live panel) and docs/adr/0002-erwaehnungen-wecken-agenten.md (worker features).
// Keep this list minimal: every new capability needs a security review.
// Not visible in capabilities: the UI reads GET /api/issues/:id/runs and
// GET /api/heartbeat-runs/:runId/log with the viewer's own session (read only).
const manifest: PaperclipPluginManifestV1 = {
  id: "webscalemedia.paperclip-plugin-live",
  apiVersion: 1,
  version: "0.3.0",
  displayName: "Live",
  description: "Shows how an agent works on a task and lets mentioned agents answer.",
  author: "Webscale Media",
  categories: ["ui", "automation"],
  capabilities: ["ui.detailTab.register", "ui.action.register", ...workerFeatureCapabilities()],
  entrypoints: {
    worker: "./dist/worker.js",
    ui: "./dist/ui",
  },
  ui: {
    slots: [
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
    ],
  },
};

export default manifest;
