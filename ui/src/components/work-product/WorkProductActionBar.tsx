import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Check, Loader2, TriangleAlert } from "lucide-react";
import {
  isWorkProductActionPending,
  workProductActions,
  workProductLastAction,
  workProductPendingAction,
  workProductScheduledAt,
  type IssueWorkProduct,
  type WorkProductAction,
} from "@paperclipai/shared";
import { agentsApi } from "@/api/agents";
import { issuesApi } from "@/api/issues";
import { ApiError } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { queryKeys } from "@/lib/queryKeys";
import { cn } from "@/lib/utils";

export interface WorkProductActionBarViewProps {
  workProduct: IssueWorkProduct;
  now: number;
  agentName: string | null;
  confirming: WorkProductAction | null;
  note: string;
  error: string | null;
  busy: boolean;
  onStart: (action: WorkProductAction) => void;
  onCancel: () => void;
  onConfirm: () => void;
  onNoteChange: (note: string) => void;
}

const scheduledFormat = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

/**
 * The next step for a result outside Paperclip (M5 result cards): when it is
 * scheduled, whether a request is under way, how the last one ended, and a
 * button per action the result offers. Every action asks once before it runs.
 */
export function WorkProductActionBarView(props: WorkProductActionBarViewProps) {
  const { workProduct, now, agentName, confirming, note, error, busy } = props;
  const metadata = workProduct.metadata;
  const actions = workProductActions(workProduct, now);
  const pending = isWorkProductActionPending(metadata, now) ? workProductPendingAction(metadata, now) : null;
  const last = workProductLastAction(metadata);
  const scheduledAt = workProductScheduledAt(metadata);
  // A request the agent never answered expires and the buttons come back; say
  // so instead of silently dropping it (M5 follow-up).
  const expired = pending ? null : workProductPendingAction(metadata, now);
  const unanswered = expired && !(last?.at && Date.parse(last.at) >= Date.parse(expired.requestedAt)) ? expired : null;
  if (actions.length === 0 && !pending && !last && !scheduledAt && !error && !unanswered) return null;
  const lastLabel = last ? actionLabel(workProduct, last.key) : null;

  return (
    <div className="flex flex-col gap-1.5 px-1 text-xs" data-work-product-actions>
      {scheduledAt || pending || last || unanswered ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
          {scheduledAt ? (
            <span className="inline-flex items-center gap-1" data-scheduled-at={scheduledAt}>
              <CalendarClock aria-hidden className="h-3.5 w-3.5" />
              Scheduled for {scheduledFormat.format(new Date(scheduledAt))}
            </span>
          ) : null}
          {pending ? (
            <span className="inline-flex items-center gap-1 text-foreground" role="status">
              <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
              {pending.label} requested, {agentName ? `${agentName} is on it` : "waiting for the agent"}
            </span>
          ) : unanswered ? (
            <span className="inline-flex items-center gap-1 text-foreground" data-action-unanswered>
              <TriangleAlert aria-hidden className="h-3.5 w-3.5 text-muted-foreground" />
              {`${unanswered.label} requested ${minutesAgo(unanswered.requestedAt, now)} ago, no answer from ${agentName ?? "the agent"} yet. You can ask again.`}
            </span>
          ) : last ? (
            <span
              className={cn("inline-flex items-center gap-1", last.outcome === "failed" ? "text-destructive" : "text-foreground")}
              data-last-action={last.outcome}
            >
              {last.outcome === "failed"
                ? <TriangleAlert aria-hidden className="h-3.5 w-3.5" />
                : <Check aria-hidden className="h-3.5 w-3.5" />}
              {last.outcome === "failed"
                ? `${lastLabel} failed${last.message ? `: ${last.message}` : ""}`
                : last.message ?? `${lastLabel} done`}
            </span>
          ) : null}
        </div>
      ) : null}
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/40 px-2 py-1.5">
          <span className="min-w-0 text-foreground">{confirming.label} “{workProduct.title}”?</span>
          {confirming.input === "note" ? (
            <input
              type="text"
              value={note}
              onChange={(event) => props.onNoteChange(event.target.value)}
              maxLength={500}
              aria-label="Note for the agent"
              placeholder="Note for the agent, e.g. a new time"
              className="h-7 min-w-40 flex-1 rounded-md border border-input bg-background px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          ) : null}
          <span className="ml-auto flex items-center gap-1.5">
            <Button size="sm" className="h-7 px-2.5 text-xs" disabled={busy} onClick={props.onConfirm}>Confirm</Button>
            <Button size="sm" variant="ghost" className="h-7 px-2.5 text-xs" disabled={busy} onClick={props.onCancel}>Cancel</Button>
          </span>
        </div>
      ) : actions.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {actions.map((action) => (
            <Button key={action.key} size="sm" variant="outline" className="h-7 px-2.5 text-xs" disabled={busy} onClick={() => props.onStart(action)}>
              {action.label}
            </Button>
          ))}
        </div>
      ) : null}
      {error ? <p role="alert" className="text-destructive">{error}</p> : null}
    </div>
  );
}

function minutesAgo(iso: string, now: number): string {
  const minutes = Math.max(1, Math.round((now - Date.parse(iso)) / 60_000));
  return minutes < 120 ? `${minutes} min` : `${Math.round(minutes / 60)} h`;
}

function actionLabel(product: IssueWorkProduct, key: string): string {
  const declared = Array.isArray(product.metadata?.actions)
    ? (product.metadata!.actions as Array<{ key?: unknown; label?: unknown }>).find((action) => action?.key === key)
    : undefined;
  if (typeof declared?.label === "string") return declared.label;
  return key === "merge" ? "Merge" : key.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
}

/** Live wrapper: sends the request and refreshes the result list afterwards. */
export function WorkProductActionBar({ workProduct }: { workProduct: IssueWorkProduct }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState<WorkProductAction | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const pending = isWorkProductActionPending(workProduct.metadata, now);
  // Re-evaluate the pending window, so a request whose run died frees the buttons again.
  useEffect(() => {
    if (!pending) return;
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, [pending]);
  const agentId = workProductPendingAction(workProduct.metadata, now)?.agentId ?? null;
  const agents = useQuery({
    queryKey: queryKeys.agents.list(workProduct.companyId),
    queryFn: () => agentsApi.list(workProduct.companyId),
    enabled: Boolean(pending && agentId),
  });
  const agentName = agents.data?.find((agent) => agent.id === agentId)?.name ?? null;
  const mutation = useMutation({
    mutationFn: (input: { action: string; note: string }) =>
      issuesApi.requestWorkProductAction(workProduct.id, input.action, input.note.trim() || null),
    onSuccess: async () => {
      setConfirming(null);
      setNote("");
      setError(null);
      setNow(Date.now());
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.issues.workProducts(workProduct.issueId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.issues.workProductPullRequestRefresh(workProduct.issueId) }),
      ]);
    },
    // The route answers in plain sentences ("Emil is paused, ..."); show them as they are.
    onError: (err: unknown) => {
      const body = err instanceof ApiError && err.body && typeof err.body === "object" ? (err.body as { error?: unknown }).error : null;
      setError(typeof body === "string" ? body : err instanceof Error ? err.message : "The request failed.");
    },
  });
  return (
    <WorkProductActionBarView
      workProduct={workProduct}
      now={now}
      agentName={agentName}
      confirming={confirming}
      note={note}
      error={error}
      busy={mutation.isPending}
      onStart={(action) => { setError(null); setConfirming(action); }}
      onCancel={() => { setConfirming(null); setNote(""); }}
      onConfirm={() => { if (confirming) mutation.mutate({ action: confirming.key, note }); }}
      onNoteChange={setNote}
    />
  );
}
