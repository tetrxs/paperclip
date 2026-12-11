import { Check, TriangleAlert } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { agentUpdatesApi, type AgentUpdate } from "@/api/agentUpdates";
import { inboxDismissalsApi } from "@/api/inboxDismissals";
import { queryKeys } from "@/lib/queryKeys";
import { deriveInitials } from "@/components/Identity";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DecisionCardFooter } from "@/components/DecisionCardFooter";
import { ANALYTICS_MASK_CLASS } from "@/lib/analytics/privacy";
import { timeAgo } from "@/lib/timeAgo";
import { issueUrl } from "@/lib/utils";
import { NeedsYouPanel, NeedsYouPanelRow } from "./NeedsYouCardKit";
import { NeedsYouTaskLink } from "./NeedsYouCardParts";

const KIND_LABEL: Record<AgentUpdate["kind"], string> = {
  problem: "Problem reported",
  result: "Result delivered",
};

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** Section title, e.g. "From your agents · 1 problem · 2 results". */
export function agentUpdatesHeading(updates: readonly AgentUpdate[]) {
  const problems = updates.filter(update => update.kind === "problem").length;
  const results = updates.length - problems;
  return ["From your agents", problems ? plural(problems, "problem") : null, results ? plural(results, "result") : null]
    .filter(Boolean).join(" · ");
}

/**
 * An agent's result or problem report, in the same card style as decisions.
 * It informs and does not wait on anyone, so it only offers Dismiss and Open.
 */
export function AgentUpdateCard({ update, onOpen, onDismiss, dismissing = false }: {
  update: AgentUpdate;
  onOpen: (href: string) => void;
  onDismiss: (update: AgentUpdate) => void;
  dismissing?: boolean;
}) {
  const agent = update.agentName ?? "An agent";
  const href = issueUrl({ id: update.issueId, identifier: update.identifier });
  const problem = update.kind === "problem";
  return <article className="coordinator-decision-card space-y-3" data-agent-update={update.kind} aria-label={`${KIND_LABEL[update.kind]} by ${agent}`}>
    <div className="flex items-center justify-between gap-4">
      <span className="text-xs leading-4.5 text-muted-foreground">{KIND_LABEL[update.kind]}</span>
      <div className="flex shrink-0 items-center gap-3 text-xs leading-4.5 text-muted-foreground">
        <span className="inline-flex items-center gap-1"><Avatar size="xs" aria-hidden="true"><AvatarFallback>{deriveInitials(agent)}</AvatarFallback></Avatar>from {agent}</span>
        <time dateTime={update.createdAt} title={new Date(update.createdAt).toLocaleString()}>{timeAgo(update.createdAt)}</time>
      </div>
    </div>
    <NeedsYouPanel>
      <NeedsYouPanelRow
        icon={problem ? <TriangleAlert className="text-(--status-task-icon-blocked)" /> : <Check className="text-(--status-task-icon-done)" />}
        title={<span className={ANALYTICS_MASK_CLASS}>{update.excerpt || update.title}</span>}
        meta={update.count > 1 ? `${update.count} reports on this task` : undefined} />
    </NeedsYouPanel>
    <DecisionCardFooter leading={<NeedsYouTaskLink onOpen={onOpen} task={{
      kind: "issue", id: update.issueId, companyId: "", title: update.title, identifier: update.identifier,
      status: update.issueStatus, href, metadata: {},
    }} />}>
      <Button type="button" variant="ghost" disabled={dismissing} onClick={() => onDismiss(update)}>Dismiss</Button>
      <Button type="button" variant="outline" onClick={() => onOpen(href)}>Open task</Button>
    </DecisionCardFooter>
  </article>;
}

/**
 * "From your agents": results and problems below the decisions. Not counted in
 * the inbox badge; dismissing one hides it until the agent reports again.
 */
export function AgentUpdatesSection({ companyId, onOpen }: { companyId: string; onOpen: (href: string) => void }) {
  const queryClient = useQueryClient();
  const queryKey = queryKeys.agentUpdates(companyId);
  const updates = useQuery({ queryKey, queryFn: () => agentUpdatesApi.list(companyId), refetchInterval: 60_000 });
  const dismiss = useMutation({
    mutationFn: (update: AgentUpdate) => inboxDismissalsApi.dismiss(companyId, update.key, update.fingerprint),
    onMutate: async (update) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<AgentUpdate[]>(queryKey);
      queryClient.setQueryData<AgentUpdate[]>(queryKey, rows => rows?.filter(row => row.key !== update.key));
      return { previous };
    },
    onError: (_error, _update, context) => queryClient.setQueryData(queryKey, context?.previous),
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
  const rows = updates.data ?? [];
  if (rows.length === 0) return null;
  return <section className="space-y-3" aria-label="From your agents" data-agent-updates>
    <h2 className="text-base font-medium">{agentUpdatesHeading(rows)}</h2>
    {rows.map(update => <AgentUpdateCard key={update.key} update={update} onOpen={onOpen} onDismiss={dismiss.mutate}
      dismissing={dismiss.isPending && dismiss.variables?.key === update.key} />)}
  </section>;
}
