import { Navigate } from "@/lib/router";
import { useCoordinatorWorkspaceEnabled } from "../hooks/useCoordinatorWorkspaceEnabled";
import { approvalsListTarget } from "../lib/coordinator-navigation";
import { Approvals } from "./Approvals";

/** `/approvals/pending` and `/approvals/all`: the Inbox in the coordinator. */
export function ApprovalsListRoute() {
  const { enabled, loaded } = useCoordinatorWorkspaceEnabled();
  if (!loaded) return null;
  const target = approvalsListTarget({ coordinator: enabled });
  return target ? <Navigate to={target} replace /> : <Approvals />;
}
