import type { PluginDetailTabProps } from "@paperclipai/plugin-sdk/ui";
import { LivePanelView } from "./components/LivePanel.js";
import { LiveTabView } from "./components/LiveTab.js";

/** Slot "live" (detailTab on issues), ADR 0001. */
export function LiveTab({ context }: PluginDetailTabProps) {
  return <LiveTabView issueId={context.entityId} companyId={context.companyId ?? null} />;
}

/** Slot "live-panel" (taskDetailView on issues): visible in Paperclip's default task page (ADR 0003). */
export function LivePanel({ context }: PluginDetailTabProps) {
  return <LivePanelView issueId={context.entityId} companyId={context.companyId ?? null} />;
}

export { KanbanDefault } from "./kanban/KanbanDefault.js";
