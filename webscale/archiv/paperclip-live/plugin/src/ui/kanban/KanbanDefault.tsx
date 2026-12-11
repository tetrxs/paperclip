import { useEffect } from "react";
import type { PluginHostContext } from "@paperclipai/plugin-sdk/ui";
import { applyKanbanDefault } from "./applyKanbanDefault.js";

/** Slot "kanban-default" (appShellOverlay). Renders nothing. */
export function KanbanDefault({ context }: { context: PluginHostContext }) {
  const companyId = context.companyId;
  useEffect(() => {
    if (!companyId) return;
    try {
      applyKanbanDefault(window.localStorage, companyId);
    } catch {
      // No localStorage (private mode, blocked): keep the host default.
    }
  }, [companyId]);
  return null;
}
