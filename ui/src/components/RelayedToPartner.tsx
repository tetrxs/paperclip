import { useQuery } from "@tanstack/react-query";
import { federationApi } from "../api/federation";
import { federationLinkStatus, type FederationLinkStatus } from "../lib/federation-status";
import { queryKeys } from "../lib/queryKeys";

/**
 * Under a message to a partner's agent: it went to the partner, and the answer
 * comes here. If the link has no contact right now, it says so instead.
 */
export function RelayedToPartnerNote({ partner, state }: { partner: string; state: FederationLinkStatus | null }) {
  if (state?.tone === "problem") {
    return (
      <p data-testid="task-chat-relayed-to-partner" className="mt-4 text-sm text-destructive">
        Not with {partner} yet. {state.text}
      </p>
    );
  }
  if (state?.tone === "retrying") {
    return (
      <p data-testid="task-chat-relayed-to-partner" className="mt-4 text-sm text-muted-foreground">
        Not with {partner} yet. {state.text}
      </p>
    );
  }
  if (state?.tone === "paused") {
    return (
      <p data-testid="task-chat-relayed-to-partner" className="mt-4 text-sm text-muted-foreground">
        Not delivered to {partner}. {state.text}
      </p>
    );
  }
  return (
    <p data-testid="task-chat-relayed-to-partner" className="mt-4 text-sm text-muted-foreground">
      Sent to {partner}. The answer appears here.
    </p>
  );
}

export function RelayedToPartner({ companyId, linkId, partner }: { companyId: string | null | undefined; linkId: string | null; partner: string }) {
  const overview = useQuery({
    queryKey: queryKeys.federation(companyId ?? "", undefined),
    queryFn: () => federationApi.overview(companyId!),
    enabled: Boolean(companyId && linkId),
    refetchInterval: 15_000,
  });
  const link = overview.data?.links.find((entry) => entry.link.id === linkId)?.link;
  return <RelayedToPartnerNote partner={partner} state={link ? federationLinkStatus(link) : null} />;
}
