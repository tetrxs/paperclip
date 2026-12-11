import { Boxes, CircleCheck, Compass, Folder, History, Inbox, LayoutDashboard, MessageCircle, MonitorDot, Network, Repeat, Search, Settings, Unplug, type LucideIcon } from "lucide-react";

export type CoordinatorDestination = { label: string; to: string; icon: LucideIcon };

/** The three fixed entries at the top of the sidebar. Everything else lives in More. */
// Dashboard is always the fixed dashboard (M8); agent dashboards sit in More.
export function coordinatorPrimaryDestinations(_options: { responsibilitiesHome: boolean }): CoordinatorDestination[] {
  return [
    { label: "Dashboard", to: "/dashboard", icon: LayoutDashboard },
    { label: "Tasks", to: "/issues", icon: CircleCheck },
    { label: "Inbox", to: "/decisions", icon: Inbox },
  ];
}

/**
 * More, in groups that the menu separates with a line. With the
 * Responsibilities flag on, the agent-built dashboards are parked here.
 */
export function coordinatorMoreDestinations({ responsibilitiesHome, cases }: { responsibilitiesHome: boolean; cases: boolean }): CoordinatorDestination[][] {
  return [
    [
      { label: "Chat", to: "/chats", icon: MessageCircle },
      { label: "Search", to: "/search", icon: Search },
      { label: "Control room", to: "/control-room", icon: MonitorDot },
      { label: "Projects", to: "/projects", icon: Folder },
      { label: "Routines", to: "/routines", icon: Repeat },
      { label: "Artifacts", to: "/artifacts", icon: Boxes },
      ...(cases ? [{ label: "Cases", to: "/cases", icon: Boxes }] : []),
      ...(responsibilitiesHome ? [{ label: "Agent dashboards", to: "/responsibilities", icon: Compass }] : []),
    ],
    [
      { label: "Agents", to: "/agents/all", icon: Network },
      { label: "Skills", to: "/skills", icon: Boxes },
      { label: "Plugins", to: "/apps", icon: Unplug },
      { label: "Audit", to: "/activity", icon: History },
    ],
    [{ label: "Settings", to: "/settings", icon: Settings }],
  ];
}

/**
 * Approvals live in the Inbox in the coordinator workspace (M7), so the old
 * list pages lead there. The classic workspace keeps its own list.
 */
export function approvalsListTarget({ coordinator }: { coordinator: boolean }): string | null {
  return coordinator ? "/decisions" : null;
}
