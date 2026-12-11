import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing } from "lucide-react";
import {
  notificationPreferencesApi,
  type NotificationKind,
  type NotificationPreferencesView as PreferencesValue,
} from "@/api/notification-preferences";
import { describeError } from "@/api/errors";
import { QueryErrorState, useQueryView } from "@/components/QueryView";
import { ToggleSwitch } from "@/components/ui/toggle-switch";

const KINDS: { kind: NotificationKind; label: string; description: string }[] = [
  { kind: "approval_needed", label: "Approval needed", description: "An agent asks for your approval." },
  { kind: "issue_blocked", label: "Task blocked", description: "A task cannot continue without help." },
  { kind: "issue_done", label: "Task done", description: "A task you are responsible for is finished." },
  { kind: "run_failed", label: "Run failed", description: "An agent's run ended with an error." },
];

const queryKey = (companyId: string) => ["notification-preferences", companyId, "me"] as const;

export function NotificationPreferencesView({
  value,
  onToggle,
  pending = false,
}: {
  value: PreferencesValue;
  onToggle: (kind: NotificationKind, enabled: boolean) => void;
  pending?: boolean;
}) {
  const { delivery } = value;
  return (
    <section className="space-y-4" aria-label="Notifications outside Paperclip">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <BellRing className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          <h2 className="text-base font-semibold">Notifications</h2>
        </div>
        {delivery.linked ? (
          <p className="text-sm text-muted-foreground">
            Discord DM{delivery.handle ? ` to @${delivery.handle}` : ""} from your company&apos;s Discord bot.
          </p>
        ) : (
          <p className="text-sm text-muted-foreground" data-notification-unlinked="">
            No Discord account linked yet. Message your company&apos;s Discord bot and link your account; messages start once it is linked.
          </p>
        )}
      </div>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {KINDS.map(({ kind, label, description }) => (
          <li key={kind} className="flex items-center justify-between gap-4 px-3 py-2.5">
            <div className="min-w-0">
              <p className="text-sm font-medium">{label}</p>
              <p className="text-xs text-muted-foreground">{description}</p>
            </div>
            <ToggleSwitch
              checked={value.preferences[kind]}
              onCheckedChange={(enabled) => onToggle(kind, enabled)}
              disabled={pending}
              aria-label={label}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A person's switches for messages outside Paperclip, saved on each toggle. */
export function NotificationPreferencesControl({ companyId }: { companyId: string | null | undefined }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: companyId ? queryKey(companyId) : ["notification-preferences", "none"],
    queryFn: () => notificationPreferencesApi.getMine(companyId!),
    enabled: !!companyId,
  });
  const view = useQueryView(query);
  const mutation = useMutation({
    mutationFn: (patch: Partial<Record<NotificationKind, boolean>>) => notificationPreferencesApi.updateMine(companyId!, patch),
    onSuccess: (next) => queryClient.setQueryData(queryKey(companyId!), next),
  });

  if (!companyId) return null;
  if (view.kind === "error") {
    return <QueryErrorState error={view.error} action="load your notification settings" onRetry={view.retry} retrying={view.isFetching} />;
  }
  if (!query.data) return <div className="text-sm text-muted-foreground">Loading notification settings…</div>;
  return (
    <div className="space-y-2">
      <NotificationPreferencesView
        value={query.data}
        pending={mutation.isPending}
        onToggle={(kind, enabled) => mutation.mutate({ [kind]: enabled })}
      />
      {mutation.error ? (
        <p role="alert" className="text-sm text-destructive">{describeError(mutation.error, { action: "save the setting" }).body}</p>
      ) : null}
    </div>
  );
}
