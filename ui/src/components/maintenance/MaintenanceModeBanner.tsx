import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, Hourglass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { instanceSettingsApi } from "../../api/instanceSettings";
import { queryKeys } from "../../lib/queryKeys";
import { describeMaintenance } from "./maintenance-mode";

/** Polls the task drain while it is on; non-admins get a 403 once and the banner stays hidden. */
export function useTaskDrainStatus() {
  return useQuery({
    queryKey: queryKeys.instance.taskDrain,
    queryFn: () => instanceSettingsApi.getTaskDrain(),
    retry: false,
    refetchInterval: (query) => (query.state.error ? false : query.state.data?.draining ? 5_000 : 60_000),
  });
}

/** App-wide notice while maintenance mode holds new runs. */
export function MaintenanceModeBanner() {
  const queryClient = useQueryClient();
  const status = useTaskDrainStatus();
  const stop = useMutation({
    mutationFn: () => instanceSettingsApi.stopTaskDrain(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.instance.taskDrain }),
  });
  const summary = describeMaintenance(status.data, new Date());
  if (!summary) return null;
  const Icon = summary.tone === "ready" ? CircleCheck : Hourglass;
  return (
    <div
      role="status"
      data-testid="maintenance-mode-banner"
      className={cn(
        "flex items-center gap-3 border-b px-4 py-2 text-sm",
        summary.tone === "ready" ? "border-border bg-muted/60" : "border-border bg-muted/30",
      )}
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1">
        <span className="font-medium">{summary.title}</span>
        <span className="ml-2 text-muted-foreground">{summary.detail}</span>
      </div>
      <Button variant="outline" size="sm" disabled={stop.isPending} onClick={() => stop.mutate()}>
        End maintenance mode
      </Button>
    </div>
  );
}
