import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { instanceSettingsApi } from "../../api/instanceSettings";
import { queryKeys } from "../../lib/queryKeys";
import { describeMaintenance, MAINTENANCE_DURATIONS } from "./maintenance-mode";
import { useTaskDrainStatus } from "./MaintenanceModeBanner";

/** Instance settings card that starts and ends maintenance mode (the instance task drain). */
export function MaintenanceModeSection() {
  const queryClient = useQueryClient();
  const status = useTaskDrainStatus();
  const [duration, setDuration] = useState(0);
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.instance.taskDrain });
  const start = useMutation({
    mutationFn: () => instanceSettingsApi.startTaskDrain(MAINTENANCE_DURATIONS[duration].ttlMs),
    onSettled: refresh,
  });
  const stop = useMutation({ mutationFn: () => instanceSettingsApi.stopTaskDrain(), onSettled: refresh });
  if (status.isError) return null;
  const summary = describeMaintenance(status.data, new Date());
  const error = start.error ?? stop.error;
  return (
    <section data-testid="maintenance-mode-section">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1.5">
          <h2 className="text-sm font-semibold">Maintenance mode</h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Hold new runs while running ones finish normally, for example before an update or a restart. Wakes are kept
            and start when maintenance mode ends. Nothing is cancelled.
          </p>
          {summary ? <p className="text-sm font-medium">{summary.title}</p> : null}
          {error ? <p className="text-sm text-destructive">{error instanceof Error ? error.message : String(error)}</p> : null}
        </div>
        {summary ? (
          <Button variant="outline" size="sm" disabled={stop.isPending} onClick={() => stop.mutate()}>
            End
          </Button>
        ) : (
          <div className="flex shrink-0 items-center gap-2">
            <select
              aria-label="Maintenance mode duration"
              className="h-8 rounded-md border border-input bg-background px-2 text-sm"
              value={duration}
              onChange={(event) => setDuration(Number(event.target.value))}
            >
              {MAINTENANCE_DURATIONS.map((option, index) => (
                <option key={option.label} value={index}>
                  {option.label}
                </option>
              ))}
            </select>
            <Button size="sm" disabled={start.isPending || status.isLoading} onClick={() => start.mutate()}>
              Start
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
