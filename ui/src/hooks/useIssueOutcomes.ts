import { useQuery } from "@tanstack/react-query";
import { ISSUE_SUMMARIES_MAX_IDS, type IssueOutcomeSummary } from "@paperclipai/shared";
import { issuesApi } from "../api/issues";

const EMPTY = new Map<string, IssueOutcomeSummary>();

/**
 * What each task on screen produced, read in blocks of fifty ids. `refreshKey`
 * should change when runs end, so a card's summary follows the work without
 * polling.
 */
export function useIssueOutcomes({
  companyId,
  issueIds,
  enabled,
  refreshKey,
}: {
  companyId: string | null | undefined;
  issueIds: readonly string[];
  enabled: boolean;
  refreshKey?: string;
}): ReadonlyMap<string, IssueOutcomeSummary> {
  const ids = [...new Set(issueIds)].sort();
  const query = useQuery({
    queryKey: ["issue-outcomes", companyId, ids.join(","), refreshKey ?? ""],
    enabled: enabled && !!companyId && ids.length > 0,
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const chunks: string[][] = [];
      for (let offset = 0; offset < ids.length; offset += ISSUE_SUMMARIES_MAX_IDS) chunks.push(ids.slice(offset, offset + ISSUE_SUMMARIES_MAX_IDS));
      const rows = (await Promise.all(chunks.map((chunk) => issuesApi.outcomes(companyId!, chunk)))).flat();
      return new Map(rows.map((row) => [row.issueId, row]));
    },
    placeholderData: (previous) => previous,
  });
  return query.data ?? EMPTY;
}
