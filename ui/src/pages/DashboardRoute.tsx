import { useCoordinatorWorkspaceEnabled } from "../hooks/useCoordinatorWorkspaceEnabled";
import { Dashboard } from "./Dashboard";
import { WorkDashboard } from "./WorkDashboard";

/** `/dashboard`: the fixed work dashboard in the coordinator (M8), the classic one otherwise. */
export function DashboardRoute() {
  const { enabled, loaded } = useCoordinatorWorkspaceEnabled();
  if (!loaded) return null;
  return enabled ? <WorkDashboard /> : <Dashboard />;
}
