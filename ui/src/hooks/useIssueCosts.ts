import { useQuery } from "@tanstack/react-query";
import { costsApi } from "../api/costs";

const MAX_IDS_PER_REQUEST = 200;
const EMPTY = new Map<string, number>();

/**
 * Recorded cost per issue (with sub-tasks) for the cards on screen, in as few
 * requests as possible. `refreshKey` should change when runs end, so a card's
 * cost follows the work without polling. Missing access just means no costs.
 */
export function useIssueCosts({
  companyId,
  issueIds,
  enabled,
  refreshKey,
}: {
  companyId: string | null | undefined;
  issueIds: readonly string[];
  enabled: boolean;
  refreshKey?: string;
}): ReadonlyMap<string, number> {
  const ids = [...new Set(issueIds)].sort();
  const query = useQuery({
    queryKey: ["costs-by-issue", companyId, ids.join(","), refreshKey ?? ""],
    enabled: enabled && !!companyId && ids.length > 0,
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const chunks: string[][] = [];
      for (let offset = 0; offset < ids.length; offset += MAX_IDS_PER_REQUEST) chunks.push(ids.slice(offset, offset + MAX_IDS_PER_REQUEST));
      const rows = (await Promise.all(chunks.map((chunk) => costsApi.byIssues(companyId!, chunk)))).flat();
      return new Map(rows.map((row) => [row.issueId, row.costCents]));
    },
    placeholderData: (previous) => previous,
  });
  return query.data ?? EMPTY;
}
